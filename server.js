const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
app.use(express.json());
app.use(cors());

const DB_FILE = path.join(__dirname, 'database.json');

if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify({ keys: [] }, null, 2));
}

const getDB = () => JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
const saveDB = (data) => fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));

// ---------------- واجهة الويب (لوحة التحكم) ----------------
app.get('/', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>OnlyCheat Admin</title>
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', sans-serif; }
        body { background: #0f1115; color: #fff; display: flex; justify-content: center; align-items: center; height: 100vh; }
        .container { background: #1a1d24; padding: 30px; border-radius: 10px; width: 400px; text-align: center; border: 1px solid #2a2d35; }
        h2 { color: #ff4757; margin-bottom: 20px; }
        .input-group { text-align: left; margin-bottom: 15px; }
        label { display: block; font-size: 12px; color: #888; margin-bottom: 5px; }
        input { width: 100%; padding: 12px; background: #0f1115; border: 1px solid #2a2d35; color: #fff; border-radius: 5px; outline: none; }
        button { width: 100%; padding: 12px; background: #ff4757; color: #fff; border: none; border-radius: 5px; font-weight: bold; cursor: pointer; transition: 0.3s; margin-top: 10px; }
        button:hover { background: #ff6b81; }
        .result { margin-top: 20px; padding: 10px; background: #0f1115; border-radius: 5px; color: #00ffcc; font-weight: bold; display: none; word-break: break-all; }
        .error { color: #ff4757; }
        .keys-list { margin-top: 20px; text-align: left; font-size: 12px; max-height: 150px; overflow-y: auto; background: #0f1115; padding: 10px; border-radius: 5px; }
      </style>
    </head>
    <body>
      <div class="container">
        <h2>OnlyCheat Key Generator</h2>
        
        <div class="input-group">
          <label>Custom Key Name (Optional)</label>
          <input type="text" id="customKey" placeholder="e.g. VIP-KEY (leave empty for random)">
        </div>

        <div class="input-group">
          <label>Duration (Days)</label>
          <input type="number" id="days" value="30" placeholder="Duration in days" min="1">
        </div>

        <button onclick="generate()">Generate Key</button>
        
        <div id="result" class="result"></div>

        <div class="keys-list" id="keysList">
          <!-- المفاتيح تظهر هنا -->
        </div>
      </div>

      <script>
        async function generate() {
          const customKey = document.getElementById('customKey').value.trim();
          const days = document.getElementById('days').value;
          
          const res = await fetch('/api/admin/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adminSecret: 'OnlyCheatAdmin123', duration: parseInt(days), customKey: customKey || null })
          });
          
          const data = await res.json();
          const resultEl = document.getElementById('result');
          resultEl.style.display = 'block';
          
          if (data.key) {
            resultEl.className = 'result';
            resultEl.innerText = "Key Generated: " + data.key;
            loadKeys(); // تحديث القائمة
          } else {
            resultEl.className = 'result error';
            resultEl.innerText = "Error: " + data.error;
          }
        }

        async function loadKeys() {
          const res = await fetch('/api/admin/keys', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adminSecret: 'OnlyCheatAdmin123' })
          });
          const keys = await res.json();
          const listEl = document.getElementById('keysList');
          listEl.innerHTML = '<strong>All Keys:</strong><br>';
          keys.forEach(k => {
            const expired = new Date() > new Date(k.expiresAt) ? '(Expired)' : '';
            listEl.innerHTML += \`• \${k.key} - \${new Date(k.expiresAt).toLocaleDateString()} \${expired}<br>\`;
          });
        }

        loadKeys();
      </script>
    </body>
    </html>
  `);
});

// ---------------- الـ APIs ----------------

// 1. مسار تفعيل المفتاح (يستخدمه التطبيق)
app.post('/api/activate', (req, res) => {
  const { key, hwid } = req.body;
  if (!key || !hwid) return res.status(400).json({ error: 'Missing key or HWID' });

  const db = getDB();
  const foundKey = db.keys.find(k => k.key === key.trim());

  if (!foundKey) return res.status(404).json({ error: 'Invalid key' });
  if (!foundKey.isActive) return res.status(403).json({ error: 'Key is disabled' });
  if (new Date() > new Date(foundKey.expiresAt)) return res.status(403).json({ error: 'Key expired' });
  
  if (foundKey.usedBy && foundKey.usedBy !== hwid) {
    return res.status(403).json({ error: 'Key locked to another device' });
  }

  if (!foundKey.usedBy) {
    foundKey.usedBy = hwid;
    saveDB(db);
  }

  res.json({ success: true, message: 'Activated successfully', expiresAt: foundKey.expiresAt });
});

// 2. مسار إضافة مفتاح جديد (تستخدمه لوحة التحكم)
app.post('/api/admin/generate', (req, res) => {
  const { adminSecret, duration, customKey } = req.body;
  if (adminSecret !== 'OnlyCheatAdmin123') return res.status(403).json({ error: 'Unauthorized' });

  const db = getDB();
  
  const key = customKey || ('ONLY-' + Math.random().toString(36).substr(2, 4).toUpperCase() + '-' + Math.random().toString(36).substr(2, 4).toUpperCase() + '-' + Math.random().toString(36).substr(2, 4).toUpperCase());
  
  // التأكد أن المفتاح غير موجود من قبل
  if (db.keys.find(k => k.key === key)) {
    return res.status(400).json({ error: 'Key already exists' });
  }

  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + duration);

  db.keys.push({ key, duration, createdAt: new Date(), expiresAt, usedBy: null, isActive: true });
  saveDB(db);

  res.json({ success: true, key, expiresAt });
});

// 3. مسار جلب كل المفاتيح
app.post('/api/admin/keys', (req, res) => {
  const { adminSecret } = req.body;
  if (adminSecret !== 'OnlyCheatAdmin123') return res.status(403).json({ error: 'Unauthorized' });

  const db = getDB();
  res.json(db.keys);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));