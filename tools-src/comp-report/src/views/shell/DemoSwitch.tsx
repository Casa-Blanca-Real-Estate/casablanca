// The demo switch (Kimani, 2026-12-08): a small switch in the page's bottom-left corner, for admins only,
// that hides every dev-only thing so a demo from his own account looks one-to-one with an agent's. It stays
// visible in demo mode (quiet), so he can turn it back on. Flipping it reloads the page: every screen reads it.
import { useState } from 'react';
import { demoMode, setDemoMode } from '../../dev-settings.ts';
import type { Me } from '../../api.ts';
import '../../styles/demo.css';

export function DemoSwitch({ me }: { me: Me }) {
  const [on] = useState(demoMode);
  if (me.user.role !== 'admin' && !me.user.guest) return null;
  return (
    <button
      type="button"
      className={`demo-switch${on ? ' on' : ''}`}
      aria-pressed={on}
      title={on ? 'Demo mode: dev things are hidden. Click to show them again.' : 'Demo mode: hide sample data, dev tools and admin panels, as an agent sees it.'}
      onClick={() => {
        setDemoMode(!on);
        location.reload();
      }}
    >
      <span className="demo-switch-dot" aria-hidden="true" />
      {on ? 'Demo on' : 'Demo'}
    </button>
  );
}
