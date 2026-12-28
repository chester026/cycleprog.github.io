import React from 'react';
import { useGrantUserPro, useRevokeUserPro } from '../../data/hooks';
import { Button, Modal, useToast } from '../../ui';

const DAY_MS = 86400000;
// What a hand-given Pro can run for. `days: null` = until it is taken back.
const DURATIONS = [
  { label: '1 month', days: 30 },
  { label: '3 months', days: 90 },
  { label: '1 year', days: 365 },
  { label: 'No end date', days: null },
];

function describePlan(user) {
  if (user.plan !== 'pro') return 'is on the Free plan.';
  if (user.pro_source === 'staff') return 'is Pro as an admin. Pro given here would stay if the admin flag is removed.';
  const until = user.pro_expires_at ? `until ${new Date(user.pro_expires_at).toLocaleDateString('en-GB')}` : 'with no end date';
  return `is Pro ${until} (${user.pro_source}).`;
}

/**
 * Gives or takes back Pro for one rider (docs/plans/pro-accounts.md) — the
 * only way an account becomes Pro until purchases exist. Giving it again
 * replaces the end date. A store subscription is not something to take back
 * here, so the button is offered for hand-given Pro only.
 */
export default function ProDialog({ user, onClose }) {
  const grantPro = useGrantUserPro();
  const revokePro = useRevokeUserPro();
  const toast = useToast();
  const busy = grantPro.isPending || revokePro.isPending;

  if (!user) return null;

  const give = async ({ label, days }) => {
    try {
      const expiresAt = days == null ? null : new Date(Date.now() + days * DAY_MS).toISOString();
      await grantPro.mutateAsync({ userId: user.id, expiresAt });
      toast.success(`${user.email}: Pro, ${label.toLowerCase()}`);
      onClose();
    } catch (err) {
      toast.error(`Failed to give Pro: ${err.message}`);
    }
  };

  const takeBack = async () => {
    try {
      await revokePro.mutateAsync(user.id);
      toast.success(`${user.email}: back on Free`);
      onClose();
    } catch (err) {
      toast.error(`Failed to take Pro back: ${err.message}`);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="BikeLab Pro"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <p className="pro-dialog-text">
        <strong>{user.email}</strong> {describePlan(user)}
      </p>
      <div className="pro-dialog-actions">
        {DURATIONS.map((duration) => (
          <Button key={duration.label} variant="primary" size="sm" disabled={busy} onClick={() => give(duration)}>
            {duration.label}
          </Button>
        ))}
        {user.plan === 'pro' && user.pro_source === 'admin' && (
          <Button variant="danger" size="sm" disabled={busy} onClick={takeBack}>
            Take Pro back
          </Button>
        )}
      </div>
    </Modal>
  );
}
