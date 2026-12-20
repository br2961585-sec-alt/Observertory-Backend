'use client';

import { useState } from 'react';
import { ShieldAlert, Save } from 'lucide-react';
import Modal from '../ui/Modal';
import Input from '../ui/Input';
import Dropdown from '../ui/Dropdown';
import Button from '../ui/Button';

const RISK_OPTIONS = [
  { value: 'low', label: 'Low Risk' },
  { value: 'medium', label: 'Medium Risk' },
  { value: 'high', label: 'High Risk' },
  { value: 'critical', label: 'Critical Risk' },
];

const STATUS_OPTIONS = [
  { value: 'monitoring', label: 'Monitoring' },
  { value: 'reviewing', label: 'Reviewing' },
  { value: 'mitigated', label: 'Mitigated' },
  { value: 'trusted', label: 'Trusted' },
];

const RING_OPTIONS = [
  { value: '0', label: 'General / External (Advisory)' },
  { value: '1', label: 'Ring 1 · Windows Core' },
  { value: '2', label: 'Ring 2 · Drive Space' },
  { value: '3', label: 'Ring 3 · User Profiles' },
  { value: '4', label: 'Ring 4 · User Subdirs' },
];

function WatchlistFormInner({ initialData, onSave, onClose, saving }) {
  const isEditing = Boolean(initialData?.id);
  const [appName, setAppName] = useState(initialData?.appName || '');
  const [processName, setProcessName] = useState(initialData?.processName || '');
  const [cveId, setCveId] = useState(initialData?.cveId || '');
  const [riskLevel, setRiskLevel] = useState(initialData?.riskLevel || 'medium');
  const [status, setStatus] = useState(initialData?.status || 'monitoring');
  const [ring, setRing] = useState(String(initialData?.ring ?? 0));
  const [notes, setNotes] = useState(initialData?.notes || '');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!appName.trim()) {
      setError('Application or advisory name is required.');
      return;
    }
    setError('');
    try {
      await onSave({
        appName: appName.trim(),
        processName: processName.trim(),
        cveId: cveId.trim(),
        riskLevel,
        status,
        ring: Number(ring) || 0,
        notes: notes.trim(),
        source: initialData?.source || 'manual',
      });
    } catch (err) {
      setError(err?.message || 'Could not save watchlist entry.');
    }
  };

  return (
    <form id="watchlist-entry-form" onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="p-3 rounded-xl border-2 border-red-500/60 bg-red-500/10 text-xs font-mono text-[var(--status-danger)] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="Application / Target Name"
          placeholder="e.g. Chrome, PowerShell, CVE-..."
          value={appName}
          onChange={(e) => setAppName(e.target.value)}
          disabled={saving}
          required
        />
        <Input
          label="Process Executable"
          placeholder="e.g. chrome.exe"
          mono
          value={processName}
          onChange={(e) => setProcessName(e.target.value)}
          disabled={saving}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Dropdown
          label="Risk Level"
          options={RISK_OPTIONS}
          value={riskLevel}
          onChange={(e) => setRiskLevel(e.target.value)}
          disabled={saving}
        />
        <Dropdown
          label="Review Status"
          options={STATUS_OPTIONS}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          disabled={saving}
        />
        <Input
          label="CVE Reference"
          placeholder="CVE-2025-XXXX"
          mono
          value={cveId}
          onChange={(e) => setCveId(e.target.value)}
          disabled={saving}
        />
      </div>

      <Dropdown
        label="Observatory Ring Tier"
        options={RING_OPTIONS}
        value={ring}
        onChange={(e) => setRing(e.target.value)}
        disabled={saving}
      />

      <div className="space-y-1.5">
        <label
          htmlFor="watchlist-notes"
          className="block text-xs font-mono font-bold text-[var(--foreground)] uppercase tracking-wider"
        >
          Privacy &amp; Investigation Notes
        </label>
        <textarea
          id="watchlist-notes"
          rows={4}
          maxLength={2000}
          disabled={saving}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Expected mic/camera/location permissions, remediation steps, or suspicious folder touches..."
          className="w-full bg-[var(--surface-subtle)] text-[var(--foreground)] placeholder:text-[var(--subtle-text)] text-xs font-mono py-2.5 px-3.5 rounded-xl border-2 border-[var(--border-color)] shadow-[2px_2px_0px_var(--shadow-color)] focus:outline-none focus:bg-[var(--card-bg)] focus:shadow-[3px_3px_0px_var(--accent-orange)] resize-y disabled:opacity-50"
        />
        <div className="text-[10px] font-mono text-[var(--subtle-text)] text-right">
          {notes.length} / 2000
        </div>
      </div>

      <div className="pt-2 flex items-center justify-end gap-2.5">
        <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="sm" icon={Save} disabled={saving}>
          {saving ? 'Saving...' : isEditing ? 'Update Entry' : 'Save to Watchlist'}
        </Button>
      </div>
    </form>
  );
}

export default function WatchlistModal({
  isOpen,
  onClose,
  initialData = null,
  onSave,
  saving = false,
}) {
  const isEditing = Boolean(initialData?.id);
  const formKey = isOpen
    ? `${initialData?.id || 'new'}-${initialData?.appName || ''}-${initialData?.cveId || ''}`
    : 'closed';

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? undefined : onClose}
      title={isEditing ? 'Edit Watchlist Entry' : 'Add to Security Watchlist'}
      subtitle="Stored per-user in Firebase Realtime Database"
      maxWidth="max-w-xl"
    >
      <WatchlistFormInner
        key={formKey}
        initialData={initialData}
        onSave={onSave}
        onClose={onClose}
        saving={saving}
      />
    </Modal>
  );
}
