import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Cpu,
  FlaskConical,
  GitBranch,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { CinematicLandingScene } from '../components/CinematicLandingScene';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const LandingPage: React.FC = () => {
  const { user, login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [phase, setPhase] = useState<'playing' | 'docked'>('playing');
  const [replayKey, setReplayKey] = useState(0);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setPhase('docked'), 3400);
    return () => clearTimeout(timer);
  }, [replayKey]);

  const handleQuickLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      showToast('Enter your email/username and password.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
      showToast('Welcome back to FINORA AI.', 'success');
      navigate('/dashboard');
    } catch (err: any) {
      showToast(err.message || 'Login failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const replayIntro = () => {
    setPhase('playing');
    setReplayKey((k) => k + 1);
  };

  const scrollToExplore = () => {
    document.getElementById('explore-finora')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#060a09] text-slate-100 overflow-x-hidden">
      {/* Top Navbar */}
      <header className="relative z-20 max-w-7xl mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-gold-500 flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-slate-950" />
          </div>
          <span className="font-display font-bold text-lg tracking-wider text-white">FINORA AI</span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={replayIntro}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:text-white bg-white/5 border border-white/10 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Replay 3D Intro
          </button>
          {user ? (
            <Link
              to="/dashboard"
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
            >
              Open Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-200 hover:text-white transition"
              >
                Login
              </Link>
              <Link
                to="/signup"
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
              >
                Get Started
              </Link>
            </>
          )}
        </div>
      </header>

      {/* Hero Section with 3D Wallet/Card Animation + Live Interactive Login Panel */}
      <section className="relative min-h-[86vh] flex items-center">
        <CinematicLandingScene animationPhase={phase} replayKey={replayKey} />

        <div className="relative z-10 max-w-7xl mx-auto px-6 py-12 grid lg:grid-cols-12 gap-10 items-center w-full">
          {/* Left Hero Narrative */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7 }}
            className="lg:col-span-7 space-y-6"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-medium">
              <ShieldCheck className="w-4 h-4 text-gold-400" />
              Personal Financial Digital Twin & Future Decision Intelligence
            </div>

            <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight text-white leading-[1.08]">
              FINORA AI
              <span className="block mt-2 text-2xl sm:text-4xl bg-gradient-to-r from-emerald-300 via-gold-300 to-emerald-400 bg-clip-text text-transparent">
                Your Money. Your Future. Your Intelligence.
              </span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300/90 max-w-2xl leading-relaxed">
              Understand your financial behavior, simulate your future, identify hidden risks, and make smarter
              financial decisions with your personal AI financial twin.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to={user ? '/dashboard' : '/signup'}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-400 hover:from-emerald-400 hover:to-emerald-300 text-slate-950 font-semibold text-sm shadow-lg shadow-emerald-950/50 transition"
              >
                Get Started
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to={user ? '/dashboard' : '/login'}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-gold-500/40 bg-gold-500/10 hover:bg-gold-500/20 text-gold-300 font-semibold text-sm transition"
              >
                Login
              </Link>
              <button
                onClick={scrollToExplore}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-medium text-sm transition"
              >
                Explore FINORA
              </button>
            </div>
          </motion.div>

          {/* Right Card-Morphed Live Login Interface */}
          <motion.div
            initial={{ opacity: 0.25, scale: 0.92, rotateY: 18 }}
            animate={{ opacity: 1, scale: 1, rotateY: 0 }}
            transition={{ duration: 1.1, ease: 'easeOut' }}
            className="lg:col-span-5"
          >
            <div className="glass-panel-gold rounded-3xl p-6 sm:p-8 relative overflow-hidden">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.2em] text-gold-400 font-semibold">
                    FINORA ACCESS CARD
                  </div>
                  <h2 className="text-xl font-display font-bold text-white mt-0.5">
                    {user ? 'Workspace Active' : 'Enter Your Financial Twin'}
                  </h2>
                </div>
                <div className="w-10 h-7 rounded-md bg-gradient-to-br from-gold-300 to-gold-600 opacity-90 flex items-center justify-center">
                  <Lock className="w-3.5 h-3.5 text-slate-950" />
                </div>
              </div>

              {user ? (
                <div className="space-y-4">
                  <p className="text-sm text-slate-300">
                    Signed in as <span className="text-emerald-300 font-semibold">{user.full_name}</span> (@{user.username}).
                  </p>
                  <Link
                    to="/dashboard"
                    className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
                  >
                    Launch Intelligence Command Center
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleQuickLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Email or Username
                    </label>
                    <input
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="you@example.com or username"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 focus:border-emerald-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 focus:border-emerald-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <Link to="/forgot-password" className="text-gold-300 hover:text-gold-200">
                      Forgot password?
                    </Link>
                    <Link to="/signup" className="text-emerald-300 hover:text-emerald-200">
                      Create isolated account
                    </Link>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-gold-500 hover:opacity-95 text-slate-950 font-bold text-sm transition disabled:opacity-50"
                  >
                    {submitting ? 'Authenticating...' : 'Unlock Financial Twin'}
                  </button>
                </form>
              )}
            </div>
          </motion.div>
        </div>
      </section>

      {/* Explore FINORA Capabilities */}
      <section id="explore-finora" className="max-w-7xl mx-auto px-6 py-20 border-t border-emerald-500/15">
        <div className="max-w-2xl mb-12">
          <div className="text-xs uppercase tracking-widest text-gold-400 font-semibold mb-2">
            Beyond Static Expense Tracking
          </div>
          <h2 className="text-3xl font-display font-bold text-white">
            A True Decision-Support Twin Grounded in Your Real Transactions
          </h2>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: Cpu,
              title: 'Personal Digital Twin',
              desc: 'Models your income cadence, core vs spike spending, stability index, and 90-day trajectory.',
            },
            {
              icon: FlaskConical,
              title: 'Future Simulation Lab',
              desc: 'Test salary delays, unexpected emergencies, or new EMIs across 7 to 90 days with transparent assumptions.',
            },
            {
              icon: GitBranch,
              title: 'Stress Chain Analysis',
              desc: 'Visualizes how a single income delay cascades across bills, reserves, savings, and recovery duration.',
            },
            {
              icon: TrendingUp,
              title: 'Explainable ML & Chat',
              desc: 'Isolation Forest anomaly detection, Ridge forecasting with holdout MAE, and a data-grounded assistant.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="glass-panel rounded-2xl p-6 space-y-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-emerald-400" />
                </div>
                <h3 className="font-display font-semibold text-white">{card.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
