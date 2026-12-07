// Small Express server:
//  - serves the React pages from the public/ folder
//  - saves and lists messages in MySQL at /api/messages
//  - sends an email through Mailpit (SMTP) for every new message
//  - /health checks that the app and the database are OK

const express = require('express');
const path = require('path');
const mysql = require('mysql2/promise');
const nodemailer = require('nodemailer');

// All settings come from environment variables (compose's .env file).
// No passwords are written in the code.
const PORT = Number(process.env.PORT || 3000);

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost', // in compose: "mysql" (the service name)
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // MySQL 8's default login (caching_sha2_password) asks for the server's public key when TLS is not used.
  // This only happens inside our private Docker network, so we allow it for local/demo use.
  allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== 'false',
  waitForConnections: true,
  connectionLimit: 5,
});

const mailer = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'localhost', // in compose: "mailpit"
  port: Number(process.env.SMTP_PORT || 1025),
  secure: false,
});

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Health check: are the app and the database both alive?
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(500).json({ status: 'error', database: err.message });
  }
});

// All messages (newest first)
app.get('/api/messages', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, email, message, created_at FROM messages ORDER BY id DESC'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// New message: save in MySQL + email via Mailpit
app.post('/api/messages', async (req, res) => {
  const { name, email, message } = req.body || {};
  if (!name || !email || !message) {
    return res.status(400).json({ error: 'name, email and message are all required' });
  }

  try {
    const [result] = await pool.query(
      'INSERT INTO messages (name, email, message) VALUES (?, ?, ?)',
      [name, email, message]
    );

    let emailSent = true;
    try {
      await mailer.sendMail({
        from: process.env.MAIL_FROM || 'demo@example.com',
        to: email,
        subject: `Thank you ${name}, we received your message`,
        text: `Your message:\n\n${message}`,
      });
    } catch (mailErr) {
      // The message stays saved even if the email fails
      emailSent = false;
      console.error('Email was not sent:', mailErr.message);
    }

    res.status(201).json({ id: result.insertId, emailSent });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Both React pages are served from the same index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`App running on port ${PORT}`);
});
