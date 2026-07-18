require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const path = require('path');
const { initializeDatabase, query } = require('./db/index');

const app = express();
const PORT = process.env.PORT || 3000;

// Body parsing and cookies
app.use(express.json());
app.use(cookieParser(process.env.SESSION_SECRET));

// Session token cookie helper options
const getCookieOptions = () => {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production', // Disabled on http://localhost in dev
    path: '/'
  };
};

// Authentication Middleware
async function authenticateSession(req, res, next) {
  const token = req.cookies.session_token;
  if (!token) {
    return res.status(401).json({ authenticated: false, message: 'No session active' });
  }

  try {
    const sessionRes = await query(
      `SELECT s.id, s.admin_id, s.last_activity_at, u.username 
       FROM sessions s 
       JOIN admin_users u ON s.admin_id = u.id 
       WHERE s.session_token = $1`,
      [token]
    );

    if (sessionRes.rowCount === 0) {
      res.clearCookie('session_token', getCookieOptions());
      return res.status(401).json({ authenticated: false, message: 'Invalid session' });
    }

    const session = sessionRes.rows[0];
    const lastActivity = new Date(session.last_activity_at).getTime();
    const now = Date.now();
    const idleTimeout = 10 * 60 * 1000; // 10 minutes in ms

    if (now - lastActivity > idleTimeout) {
      // Session expired. Remove from database and clear cookie.
      await query('DELETE FROM sessions WHERE id = $1', [session.id]);
      res.clearCookie('session_token', getCookieOptions());
      return res.status(401).json({ authenticated: false, message: 'Session expired due to inactivity' });
    }

    // Active session: update last_activity_at
    await query(
      'UPDATE sessions SET last_activity_at = NOW() WHERE id = $1',
      [session.id]
    );

    req.user = {
      id: session.admin_id,
      username: session.username
    };
    req.sessionId = session.id;

    next();
  } catch (err) {
    console.error('Middleware auth error:', err);
    res.status(500).json({ message: 'Internal server error' });
  }
}

// Check database setup state / Auth status
app.get('/api/auth/status', async (req, res) => {
  try {
    // Check if any admin exists
    const adminCheck = await query('SELECT id FROM admin_users LIMIT 1');
    const setupRequired = adminCheck.rowCount === 0;

    if (setupRequired) {
      return res.json({ authenticated: false, setupRequired: true });
    }

    // If setup not required, check if they are logged in via session
    const token = req.cookies.session_token;
    if (!token) {
      return res.json({ authenticated: false, setupRequired: false });
    }

    const sessionRes = await query(
      `SELECT s.id, s.last_activity_at, u.username 
       FROM sessions s 
       JOIN admin_users u ON s.admin_id = u.id 
       WHERE s.session_token = $1`,
      [token]
    );

    if (sessionRes.rowCount === 0) {
      res.clearCookie('session_token', getCookieOptions());
      return res.json({ authenticated: false, setupRequired: false });
    }

    const session = sessionRes.rows[0];
    const lastActivity = new Date(session.last_activity_at).getTime();
    const now = Date.now();
    const idleTimeout = 10 * 60 * 1000;

    if (now - lastActivity > idleTimeout) {
      await query('DELETE FROM sessions WHERE id = $1', [session.id]);
      res.clearCookie('session_token', getCookieOptions());
      return res.json({ authenticated: false, setupRequired: false });
    }

    // Session is valid. Update last_activity_at.
    await query('UPDATE sessions SET last_activity_at = NOW() WHERE id = $1', [session.id]);

    res.json({
      authenticated: true,
      setupRequired: false,
      user: { username: session.username }
    });
  } catch (err) {
    console.error('Error fetching auth status:', err);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Setup Master Admin account (one-time)
app.post('/api/auth/setup', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ message: 'Username and password are required' });
  }

  try {
    // Enforce that setup only runs if zero admin users exist
    const adminCheck = await query('SELECT id FROM admin_users LIMIT 1');
    if (adminCheck.rowCount > 0) {
      return res.status(400).json({ message: 'Setup has already been completed.' });
    }

    // Hash the password and insert user
    const passwordHash = await bcrypt.hash(password, 10);
    const userRes = await query(
      'INSERT INTO admin_users (username, password_hash) VALUES ($1, $2) RETURNING id, username',
      [username.trim(), passwordHash]
    );
    const user = userRes.rows[0];

    // Create session
    const sessionToken = crypto.randomBytes(32).toString('hex');
    await query(
      'INSERT INTO sessions (admin_id, session_token) VALUES ($1, $2)',
      [user.id, sessionToken]
    );

    res.cookie('session_token', sessionToken, getCookieOptions());
    res.status(201).json({
      message: 'Master Admin created successfully',
      user: { username: user.username }
    });
  } catch (err) {
    console.error('Setup error:', err);
    res.status(500).json({ message: 'Setup failed. Please check database logs.' });
  }
});

// Login route
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ message: 'Username and password are required' });
  }

  try {
    const userRes = await query(
      'SELECT id, username, password_hash FROM admin_users WHERE username = $1',
      [username.trim()]
    );

    if (userRes.rowCount === 0) {
      return res.status(401).json({ message: 'Invalid username or password' });
    }

    const user = userRes.rows[0];
    const passwordMatch = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatch) {
      return res.status(401).json({ message: 'Invalid username or password' });
    }

    // Clean old sessions for this user (optional clean up)
    await query('DELETE FROM sessions WHERE admin_id = $1', [user.id]);

    // Create new session
    const sessionToken = crypto.randomBytes(32).toString('hex');
    await query(
      'INSERT INTO sessions (admin_id, session_token) VALUES ($1, $2)',
      [user.id, sessionToken]
    );

    res.cookie('session_token', sessionToken, getCookieOptions());
    res.json({
      message: 'Logged in successfully',
      user: { username: user.username }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ message: 'Login failed. Please check database logs.' });
  }
});

// Logout route
app.post('/api/auth/logout', async (req, res) => {
  const token = req.cookies.session_token;
  if (token) {
    try {
      await query('DELETE FROM sessions WHERE session_token = $1', [token]);
    } catch (err) {
      console.error('Error deleting session from database:', err);
    }
  }
  res.clearCookie('session_token', getCookieOptions());
  res.json({ message: 'Logged out successfully' });
});

// Mock/Placeholder Protected Endpoint to verify authentication works
app.get('/api/dashboard/summary', authenticateSession, (req, res) => {
  res.json({
    message: 'Welcome to the OPICC Administrative Dashboard',
    serverTime: new Date().toISOString(),
    user: req.user
  });
});

// Serve frontend static build files (production fallback)
const clientBuildPath = path.join(__dirname, '../client/dist');
app.use(express.static(clientBuildPath));

app.get('*', (req, res, next) => {
  // If the request starts with /api, let it fail with 404 naturally
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(clientBuildPath, 'index.html'), (err) => {
    if (err) {
      // In development, when the client isn't built yet, output a helper message
      res.status(404).send('Vite build not found. If in development, make sure to run the React client (npm run dev) on port 5173 or run the startup batch file.');
    }
  });
});

// Boot Database first, then Server
async function startServer() {
  try {
    console.log('[Init] Initializing PostgreSQL Database...');
    await initializeDatabase();
    console.log('[Init] Database is ready.');

    app.listen(PORT, () => {
      console.log(`====================================================`);
      console.log(` OPICC Node Server running on http://localhost:${PORT}`);
      console.log(`====================================================`);
    });
  } catch (err) {
    console.error('[Init] CRITICAL ERROR starting server:', err.message);
    process.exit(1);
  }
}

startServer();
