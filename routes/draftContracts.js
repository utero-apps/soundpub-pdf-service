const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const { generatePdfFromWord } = require('../utils/pdfGenerator');

const router = express.Router();
const supabaseUrl = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_ANON_KEY;
const schema = process.env.SUPABASE_DB_SCHEMA || 'soundpub';
const template = 'FINAL - DRAFT KONTRAK SOUNDPUB COMPLETE.docx';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

router.post('/generate-pdf', async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  if (!supabaseUrl || !publishableKey) {
    return res.status(503).json({ error: 'Layanan PDF belum dikonfigurasi.' });
  }

  const bearer = req.get('authorization')?.match(/^Bearer (\S+)$/i);
  if (!bearer) return res.status(401).json({ error: 'Sesi login diperlukan.' });

  const { registrationId } = req.body ?? {};
  if (typeof registrationId !== 'string' || !uuid.test(registrationId)) {
    return res.status(400).json({ error: 'ID pendaftaran tidak valid.' });
  }

  const db = createClient(supabaseUrl, publishableKey, {
    db: { schema },
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: bearer[0] } },
  });

  try {
    const { data: { user }, error: authError } = await db.auth.getUser(bearer[1]);
    if (authError || !user) return res.status(401).json({ error: 'Sesi login tidak valid.' });

    const { data: isAdmin, error: roleError } = await db.rpc('is_admin', { user_id: user.id });
    if (roleError) throw roleError;
    if (!isAdmin) return res.status(403).json({ error: 'Hanya admin yang dapat mengunduh draft kontrak.' });

    const { data: payment, error: paymentError } = await db.from('copyright_registration_payments')
      .select('payment_status').eq('registration_id', registrationId)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).maybeSingle();
    if (paymentError) throw paymentError;
    if (payment?.payment_status !== 'paid') {
      return res.status(409).json({ error: 'Draft PDF tersedia setelah pembayaran lunas.' });
    }

    const { data: registration, error: registrationError } = await db.from('copyright_registrations')
      .select('legal_name, email, contract_number').eq('id', registrationId).maybeSingle();
    if (registrationError) throw registrationError;
    if (!registration) return res.status(404).json({ error: 'Pendaftaran tidak ditemukan.' });

    const { data: word, error: templateError } = await db.storage.from('template').download(template);
    if (templateError) throw templateError;
    const date = new Date();
    const dateOptions = { timeZone: 'Asia/Jakarta' };
    const dateText = date.toLocaleDateString('id-ID', { ...dateOptions, dateStyle: 'long' });
    const pdf = await generatePdfFromWord(Buffer.from(await word.arrayBuffer()), {
      nama_pihak_kedua: registration.legal_name,
      nomor_surat: registration.contract_number || '-',
      nomor_ktp: '-',
      nomor_npwp: '-',
      nomor_rekening: '-',
      nama_bank: '-',
      Alamat: '-',
      unit_cabang: 'Soundpub',
      nomor_telp: '-',
      nama_hari: date.toLocaleDateString('id-ID', { ...dateOptions, weekday: 'long' }),
      tanggal_nomor: dateText,
      tanggal_text: dateText,
      email: registration.email,
      file_lampiran_ktp: '-',
      file_lampiran_npwp: '-',
    });

    res.type('application/pdf');
    res.attachment('Soundpub-contract-draft-' + registrationId + '.pdf');
    return res.send(Buffer.from(pdf));
  } catch (error) {
    console.error('Draft PDF generation failed', error?.code || error?.name || 'unknown');
    return res.status(500).json({ error: 'Gagal membuat draft PDF kontrak.' });
  }
});

module.exports = router;
