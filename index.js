const express = require('express');
require('dotenv').config();

const app = express();
app.use(express.json({ limit: '8kb' }));

const PORT = process.env.PORT || 3001;

const contractRoutes = require('./routes/draftContracts');
app.use('/api/contracts', contractRoutes);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'soundpub-pdf-service' });
});

app.listen(PORT, () => {
  console.log(`PDF Service running on port ${PORT}`);
});
