// Chhota Express server:
//  - public/ folder se React pages serve karta hai
//  - /api/messages par MySQL mein messages save aur list karta hai
//  - har naye message par Mailpit (SMTP) ke zariye email bhejta hai
//  - /health par check karta hai ke app aur database theek hain

const express = require('express');
const path = require('path');
const mysql = require('mysql2/promise');
const nodemailer = require('nodemailer');

// Saari settings environment variables se aati hain (compose ki .env file).
// Code mein koi password nahi likha.
const PORT = Number(process.env.PORT || 3000);

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost', // compose mein: "mysql" (service ka naam)
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // MySQL 8 ka default login (caching_sha2_password) bina TLS ke server ki public key maangta hai.
  // Yeh sirf hamare private Docker network ke andar ho raha hai, is liye local/demo ke liye ijazat de rahe hain.
  allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== 'false',
  waitForConnections: true,
  connectionLimit: 5,
});

const mailer = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'localhost', // compose mein: "mailpit"
  port: Number(process.env.SMTP_PORT || 1025),
  secure: false,
});

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Health check: app aur database dono zinda hain ya nahi
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(500).json({ status: 'error', database: err.message });
  }
});

// Saare messages (naye pehle)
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

// Naya message: MySQL mein save + Mailpit par email
app.post('/api/messages', async (req, res) => {
  const { name, email, message } = req.body || {};
  if (!name || !email || !message) {
    return res.status(400).json({ error: 'name, email aur message teeno zaroori hain' });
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
        subject: `Shukriya ${name}, aap ka message mil gaya`,
        text: `Aap ka message:\n\n${message}`,
      });
    } catch (mailErr) {
      // Email fail ho to bhi message save rehta hai
      emailSent = false;
      console.error('Email nahi gayi:', mailErr.message);
    }

    res.status(201).json({ id: result.insertId, emailSent });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// React ke dono pages ek hi index.html se chalte hain
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`App chal rahi hai: port ${PORT}`);
});
