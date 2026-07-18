import React, { useState, useEffect, useRef } from 'react';

function App() {
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [user, setUser] = useState(null);
  const [error, setError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);

  // Form states
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [formLoading, setFormLoading] = useState(false);

  // Inactivity tracking
  const inactivityTimerRef = useRef(null);
  const INACTIVITY_LIMIT = 10 * 60 * 1000; // 10 minutes in ms

  // Initial authentication check
  const checkAuthStatus = async () => {
    try {
      const res = await fetch('/api/auth/status');
      const data = await res.json();
      
      setSetupRequired(!!data.setupRequired);
      if (data.authenticated) {
        setUser(data.user);
        setSessionExpired(false);
        resetInactivityTimer();
      } else {
        setUser(null);
      }
    } catch (err) {
      console.error('Error fetching auth status:', err);
      setError('Cannot connect to the local server. Make sure the Node server is running.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkAuthStatus();
    return () => {
      clearInactivityTimer();
    };
  }, []);

  // Proactive inactivity timer implementation
  const resetInactivityTimer = () => {
    if (!user) return; // Only track logged-in users

    clearInactivityTimer();

    inactivityTimerRef.current = setTimeout(() => {
      handleAutoLock();
    }, INACTIVITY_LIMIT);
  };

  const clearInactivityTimer = () => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
    }
  };

  const handleAutoLock = async () => {
    console.log('Inactivity detected. Locking session...');
    setSessionExpired(true);
    setUser(null);
    clearInactivityTimer();
    
    // Proactively hit server to destroy session
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      console.error('Failed to log out session on server during lock:', err);
    }
  };

  // Set up global event listeners for activity tracking
  useEffect(() => {
    if (!user || sessionExpired) return;

    const activityEvents = ['mousemove', 'keydown', 'mousedown', 'scroll', 'click'];
    
    const handleActivity = () => {
      resetInactivityTimer();
    };

    activityEvents.forEach(event => {
      window.addEventListener(event, handleActivity);
    });

    // Reset initially
    resetInactivityTimer();

    return () => {
      activityEvents.forEach(event => {
        window.removeEventListener(event, handleActivity);
      });
      clearInactivityTimer();
    };
  }, [user, sessionExpired]);

  // Form Submissions
  const handleSetupSubmit = async (e) => {
    e.preventDefault();
    setError('');
    
    if (!username.trim() || !password) {
      setError('All fields are required.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setFormLoading(true);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.message || 'Setup failed');
      }

      setUser(data.user);
      setSetupRequired(false);
      setUsername('');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setFormLoading(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!username.trim() || !password) {
      setError('Username and password are required.');
      return;
    }

    setFormLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Login failed');
      }

      setUser(data.user);
      setSessionExpired(false);
      setUsername('');
      setPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setFormLoading(false);
    }
  };

  const handleLogout = async () => {
    setError('');
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      console.error('Error logging out:', err);
    } finally {
      setUser(null);
      setSessionExpired(false);
      clearInactivityTimer();
    }
  };

  const handleUnlockSubmit = async (e) => {
    e.preventDefault();
    setError('');
    
    if (!password) {
      setError('Password is required.');
      return;
    }

    setFormLoading(true);
    try {
      // Login with current active user or username input
      const activeUser = user?.username || 'admin';
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: activeUser, password })
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Invalid password');
      }

      setUser(data.user);
      setSessionExpired(false);
      setPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setFormLoading(false);
    }
  };

  // Render Loading state
  if (loading) {
    return (
      <div className="auth-wrapper">
        <div className="glass-panel auth-card animate-fade-in" style={{ textAlign: 'center' }}>
          <div className="auth-logo">OPICC</div>
          <div className="status-indicator" style={{ justifyContent: 'center', marginTop: '1rem' }}>
            <div className="status-dot"></div>
            Connecting to local engine...
          </div>
        </div>
      </div>
    );
  }

  // Render Setup state (very first launch)
  if (setupRequired) {
    return (
      <div className="auth-wrapper">
        <div className="glass-panel auth-card animate-fade-in">
          <div className="auth-header">
            <div className="auth-logo">OPICC</div>
            <div className="auth-subtitle">Initialize Master Admin Account</div>
          </div>
          
          {error && <div className="error-banner">{error}</div>}
          
          <form onSubmit={handleSetupSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
            <div className="form-group">
              <label className="form-label">Admin Username</label>
              <input 
                type="text" 
                className="form-input" 
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. admin"
                autoFocus
                disabled={formLoading}
              />
            </div>
            
            <div className="form-group">
              <label className="form-label">Master Password</label>
              <input 
                type="password" 
                className="form-input" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                disabled={formLoading}
              />
            </div>
            
            <div className="form-group">
              <label className="form-label">Confirm Password</label>
              <input 
                type="password" 
                className="form-input" 
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                disabled={formLoading}
              />
            </div>

            <button type="submit" className="btn-primary" disabled={formLoading}>
              {formLoading ? 'Creating Account...' : 'Set Admin & Launch'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Render Session Expired / Locked state
  if (sessionExpired) {
    return (
      <div className="lock-overlay animate-fade-in">
        <div className="glass-panel lock-card">
          <div className="lock-icon">🔒</div>
          <h2>Session Locked</h2>
          <p style={{ color: 'var(--text-secondary)', margin: '1rem 0 2rem', fontSize: '0.95rem' }}>
            For security, OPICC has locked due to 10 minutes of idle inactivity.
          </p>

          {error && <div className="error-banner">{error}</div>}

          <form onSubmit={handleUnlockSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
            <div className="form-group" style={{ textAlign: 'left' }}>
              <label className="form-label">Verify Master Password</label>
              <input 
                type="password" 
                className="form-input" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoFocus
                disabled={formLoading}
              />
            </div>
            
            <button type="submit" className="btn-primary" disabled={formLoading}>
              {formLoading ? 'Unlocking...' : 'Unlock System'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Render Login state
  if (!user) {
    return (
      <div className="auth-wrapper">
        <div className="glass-panel auth-card animate-fade-in">
          <div className="auth-header">
            <div className="auth-logo">OPICC</div>
            <div className="auth-subtitle">Offline Parts Inventory & Cash Controller</div>
          </div>

          {error && <div className="error-banner">{error}</div>}

          <form onSubmit={handleLoginSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
            <div className="form-group">
              <label className="form-label">Username</label>
              <input 
                type="text" 
                className="form-input" 
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                autoFocus
                disabled={formLoading}
              />
            </div>
            
            <div className="form-group">
              <label className="form-label">Password</label>
              <input 
                type="password" 
                className="form-input" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                disabled={formLoading}
              />
            </div>

            <button type="submit" className="btn-primary" disabled={formLoading}>
              {formLoading ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Render Logged-in Dashboard state
  return (
    <div className="app-container">
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-brand">
            OPICC<span>.</span>
          </div>
        </div>
        
        <nav className="sidebar-menu">
          <a href="#dashboard" className="sidebar-item active">
            Dashboard
          </a>
          <a href="#parts" className="sidebar-item">
            Inventory & Parts (Phase 2)
          </a>
          <a href="#billing" className="sidebar-item">
            Billing & Checkout (Phase 3)
          </a>
          <a href="#ledger" className="sidebar-item">
            Customer Ledgers (Phase 4)
          </a>
          <a href="#reports" className="sidebar-item">
            Financial Reports (Phase 5)
          </a>
        </nav>
        
        <div className="sidebar-footer">
          <div className="user-profile">
            <div className="avatar">
              {user.username.substring(0, 2).toUpperCase()}
            </div>
            <div className="user-info">
              <span className="username">{user.username}</span>
              <span className="role-badge">Master Operator</span>
            </div>
          </div>
          
          <button onClick={handleLogout} className="btn-logout">
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Administrative Area */}
      <main className="main-content">
        <header className="top-bar">
          <div className="top-bar-title">Administrative Dashboard</div>
          <div className="system-status">
            <div className="status-indicator">
              <div className="status-dot"></div>
              <span>Database Online</span>
            </div>
            <div className="status-indicator">
              <div className="status-dot"></div>
              <span>Single Session Active</span>
            </div>
          </div>
        </header>

        <section className="dashboard-viewport">
          <div className="glass-panel dashboard-hero animate-fade-in">
            <div className="hero-glow"></div>
            <h1 className="hero-title">Welcome to OPICC</h1>
            <p className="hero-description">
              You are currently logged in to the Offline Parts Inventory & Cash Controller.
              The application foundation is verified and running successfully.
            </p>
            <div style={{ marginTop: '1.5rem', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              Environment: <strong>Local Desktop Mode (Offline)</strong>
            </div>
          </div>

          <div className="stat-grid animate-fade-in" style={{ animationDelay: '0.1s' }}>
            <div className="glass-panel stat-card">
              <span className="stat-card-title">Parts In Stock</span>
              <span className="stat-card-value">—</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Available in Phase 2</span>
            </div>

            <div className="glass-panel stat-card">
              <span className="stat-card-title">Today's Cash Flow</span>
              <span className="stat-card-value">—</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Available in Phase 3</span>
            </div>

            <div className="glass-panel stat-card">
              <span className="stat-card-title">System Activity</span>
              <span className="stat-card-value">Idle Lock Armed</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--accent-amber)' }}>Auto-blanks screen after 10m idle</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
