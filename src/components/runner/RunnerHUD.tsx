import React, { useSyncExternalStore } from 'react';
import { RunnerGame } from '../../runner/RunnerGame';
import { ArmoryPanel } from './ArmoryPanel';
import { HeroSwitcher } from './HeroSwitcher';

interface RunnerHUDProps {
  game: RunnerGame;
  helpVisible: boolean;
}

function formatPlace(place: number): string {
  if (place === 1) return '1ST';
  if (place === 2) return '2ND';
  if (place === 3) return '3RD';
  return `${place}TH`;
}

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const whole = Math.floor(rem);
  const cs = Math.floor((rem - whole) * 100);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export const RunnerHUD: React.FC<RunnerHUDProps> = ({ game, helpVisible }) => {
  const hud = useSyncExternalStore(game.hudStore.subscribe, game.hudStore.getSnapshot);

  const hpPct = hud.maxHp > 0 ? Math.max(0, Math.min(1, hud.hp / hud.maxHp)) : 0;
  const shieldPct = hud.maxShield > 0 ? Math.max(0, Math.min(100, (hud.shield / hud.maxShield) * 100)) : 0;
  const overPct = Math.max(0, Math.min(100, (hud.overshield / 40) * 100));
  const boostSegs = Math.round((hud.boost / 100) * 10);
  const hpSegs = Math.round(hpPct * 10);

  return (
    <div className="runner-hud-layer">
      {/* Top Row */}
      <div className="runner-top-row">
        <div className="runner-panel runner-race-box">
          <div className="runner-place-line">
            <span className="runner-place-big">
              {formatPlace(hud.place)} / {hud.total}
            </span>
            <span className="runner-lap-tag">
              LAP {hud.lap}/{hud.laps}
            </span>
          </div>
          <div className="runner-track-row">
            <span className="runner-branch-badge">{hud.trackName}</span>
            <span className="runner-mono" style={{ fontSize: 15, fontWeight: 700 }}>
              {formatTime(hud.raceTime)}
            </span>
          </div>
        </div>

        <div className="runner-right-cluster">
          <div className="runner-panel runner-wallet-box runner-ui-interactive">
            <div className="runner-credit-pair">
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <polygon
                  points="8,2 16,2 22,8 22,16 16,22 8,22 2,16 2,8"
                  fill="#ffc93a"
                  stroke="#000000"
                  strokeWidth="2"
                />
                <polygon
                  points="10,6 14,6 18,10 18,14 14,18 10,18 6,14 6,10"
                  fill="#e59f12"
                />
              </svg>
              <span className="runner-credit-val runner-mono">{hud.credits} CR</span>
            </div>
            <span className="runner-run-coins runner-mono">+{hud.runCoins} RUN</span>
            <button
              type="button"
              className="runner-btn runner-btn-primary"
              onClick={() => game.setArmoryOpen(!hud.armoryOpen)}
            >
              ARMORY [B]
            </button>
          </div>

          {hud.killFeed.length > 0 && (
            <div className="runner-killfeed">
              {hud.killFeed.map((msg, i) => (
                <div key={`${msg}-${i}`} className="runner-kill-item">
                  {msg}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Center Status (Loading / Countdown) */}
      <div className="runner-center-banner">
        {hud.loading ? (
          <div className="runner-panel runner-loading-box">BOOTING RIG...</div>
        ) : hud.countdown > 0 ? (
          <div className="runner-countdown-num">{hud.countdown}</div>
        ) : null}
      </div>

      {/* Bottom Row */}
      <div className="runner-bottom-row">
        {/* Vitals + Speed + Gear */}
        <div className="runner-panel runner-vitals-box">
          <div className="runner-speed-gear-row">
            <div className="runner-speed-block">
              <span className="runner-speed-num runner-mono">{hud.speedKmh}</span>
              <span className="runner-label">KM/H</span>
            </div>
            <div className="runner-gear-pips">
              {[0, 1, 2, 3, 4].map((g) => (
                <div
                  key={g}
                  className={`runner-gear-pip runner-mono${g <= hud.gear ? ' active' : ''}`}
                >
                  G{g + 1}
                </div>
              ))}
            </div>
          </div>

          <div className="runner-bar-block">
            <div className="runner-bar-header">
              <span>BOOST</span>
              <span className="runner-mono">{hud.boost}%</span>
            </div>
            <div className="runner-bar-segments">
              {Array.from({ length: 10 }, (_, idx) => (
                <div
                  key={idx}
                  className={`runner-seg${idx < boostSegs ? ' boost-on' : ''}`}
                />
              ))}
            </div>
          </div>

          <div className="runner-bar-block">
            <div className="runner-bar-header">
              <span>CHASSIS HP</span>
              <span className="runner-mono">
                {hud.hp}/{hud.maxHp}
              </span>
            </div>
            <div className="runner-bar-segments">
              {Array.from({ length: 10 }, (_, idx) => (
                <div
                  key={idx}
                  className={`runner-seg${idx < hpSegs ? ' hp-on' : ''}`}
                />
              ))}
            </div>
          </div>

          <div className="runner-bar-block">
            <div className="runner-bar-header">
              <span>SHIELD{hud.overshield > 0 ? ` (+${hud.overshield})` : ''}</span>
              <span className="runner-mono">
                {hud.shield}/{hud.maxShield}
              </span>
            </div>
            <div className="runner-bar-track">
              <div
                className="runner-bar-fill"
                style={{ width: `${shieldPct}%`, backgroundColor: '#3d7bd9' }}
              />
              {hud.overshield > 0 && (
                <div
                  className="runner-bar-fill"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: `${overPct}%`,
                    backgroundColor: '#ffc21a',
                    opacity: 0.75,
                  }}
                />
              )}
            </div>
          </div>
        </div>

        {/* Center Hero Switcher & Controls */}
        <div className="runner-center-bottom">
          <HeroSwitcher
            activeHeroId={hud.heroId}
            onSelectHero={(id) => game.switchHero(id)}
          />
          {helpVisible && (
            <div className="runner-controls-strip">
              <span><b>A/D</b> LANE + HOP</span>
              <span><b>W/S</b> JUMP/SLIDE</span>
              <span><b>SHIFT</b> DODGE</span>
              <span><b>SPACE</b> BOOST</span>
              <span><b>Q/E</b> GEAR</span>
              <span><b>LMB/J</b> FIRE</span>
              <span><b>RMB/K</b> MELEE</span>
              <span><b>F</b> GADGET</span>
              <span><b>1-4</b> HERO</span>
              <span><b>B</b> ARMORY</span>
              <span><b>H</b> HIDE</span>
            </div>
          )}
        </div>

        {/* Right Loadout Readout */}
        <div className="runner-panel runner-loadout-box">
          <div className="runner-weapon-head">
            <span className="runner-weapon-name">{hud.weaponName}</span>
            {hud.overheated && <span className="runner-overheat-tag">OVERHEAT</span>}
          </div>
          <div className="runner-bar-block">
            <div className="runner-bar-header">
              <span>BARREL HEAT</span>
              <span className="runner-mono">{hud.heat}%</span>
            </div>
            <div className="runner-bar-track">
              <div
                className="runner-bar-fill"
                style={{
                  width: `${hud.heat}%`,
                  backgroundColor: hud.overheated ? '#e23b2e' : '#ffc21a',
                }}
              />
            </div>
          </div>

          <div className="runner-bar-block">
            <div className="runner-bar-header">
              <span>GADGET: {hud.gadgetName}</span>
              <span className="runner-mono">
                {hud.gadgetCdFrac <= 0.01 ? 'READY' : 'RECHARGE'}
              </span>
            </div>
            <div className="runner-bar-track">
              <div
                className="runner-bar-fill"
                style={{
                  width: `${Math.round((1 - hud.gadgetCdFrac) * 100)}%`,
                  backgroundColor: hud.gadgetCdFrac <= 0.01 ? '#9be22d' : '#ff5a1f',
                }}
              />
            </div>
          </div>

          <div className="runner-gear-mini-grid">
            <div className="runner-mini-slot">
              <div className="runner-label">THRUSTER</div>
              <div className="runner-mini-val">{hud.thrusterName}</div>
            </div>
            <div className="runner-mini-slot">
              <div className="runner-label">ARMOR</div>
              <div className="runner-mini-val">{hud.armorName}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Armory Overlay */}
      {hud.armoryOpen && <ArmoryPanel onClose={() => game.setArmoryOpen(false)} />}

      {/* Race Over Modal */}
      {hud.raceOver && (
        <div className="runner-modal-backdrop runner-ui-interactive">
          <div className="runner-panel runner-results-modal">
            <div className="runner-modal-header">
              <div>
                <div className="runner-modal-title">CIRCUIT COMPLETE</div>
                <div className="runner-modal-subtitle">
                  COINS BANKED TO SHARED ARMORY: +{hud.runCoins}
                </div>
              </div>
              <button
                type="button"
                className="runner-btn runner-btn-primary"
                onClick={() => game.restart()}
              >
                RUN AGAIN [R]
              </button>
            </div>
            <table className="runner-results-table">
              <thead>
                <tr>
                  <th>POS</th>
                  <th>RUNNER</th>
                  <th>TIME</th>
                </tr>
              </thead>
              <tbody>
                {hud.results.map((r) => (
                  <tr key={r.id} className={r.isLocal ? 'local-row' : undefined}>
                    <td className="runner-mono">{formatPlace(r.place)}</td>
                    <td>{r.name}</td>
                    <td className="runner-mono">
                      {r.finished ? formatTime(r.finishTime) : 'DNF'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

