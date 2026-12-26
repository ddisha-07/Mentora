"use client";

import { useEffect, useState } from "react";
import { Bell, Palette, ShieldCheck, Database, Save } from "lucide-react";
import Topbar from "@/components/admin/layout/Topbar";
import GlassCard from "@/components/admin/ui/GlassCard";
import Button from "@/components/admin/ui/Button";
import { Field, Input, Select } from "@/components/admin/ui/Field";
import { useToast } from "@/context/admin/ToastContext";
import { classNames } from "@/lib/admin/utils";

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={classNames("w-10 h-5.5 rounded-full transition-colors relative shrink-0", checked ? "bg-ember-500" : "bg-white/10")}
      style={{ height: 22, width: 40 }}
    >
      <span
        className={classNames("absolute top-0.5 w-4.5 h-4.5 rounded-full bg-white transition-transform", checked ? "translate-x-[19px]" : "translate-x-0.5")}
        style={{ width: 18, height: 18 }}
      />
    </button>
  );
}

export default function SettingsPage() {
  const toast = useToast();

  const [orgName, setOrgName] = useState("Mentora");
  const [supportEmail, setSupportEmail] = useState("support@mentora.io");
  const [timezone, setTimezone] = useState("UTC");
  const [emailNotifs, setEmailNotifs] = useState(true);
  const [pushNotifs, setPushNotifs] = useState(false);
  const [weeklyDigest, setWeeklyDigest] = useState(true);
  const [twoFactor, setTwoFactor] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const d = json?.data;
        if (!d) return;
        if (d.orgName) setOrgName(d.orgName);
        if (d.supportEmail) setSupportEmail(d.supportEmail);
        if (d.timezone) setTimezone(d.timezone);
        if (typeof d.emailNotifs === "boolean") setEmailNotifs(d.emailNotifs);
        if (typeof d.pushNotifs === "boolean") setPushNotifs(d.pushNotifs);
        if (typeof d.weeklyDigest === "boolean") setWeeklyDigest(d.weeklyDigest);
        if (typeof d.twoFactor === "boolean") setTwoFactor(d.twoFactor);
      })
      .catch(() => null);
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgName,
          supportEmail,
          timezone,
          emailNotifs,
          pushNotifs,
          weeklyDigest,
          twoFactor,
        }),
      });
      if (!res.ok) throw new Error("Failed to persist settings");
      toast.success("Settings saved to Firestore");
    } catch {
      toast.error("Unable to save settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <Topbar
        title="Settings"
        subtitle="Platform configuration persisted in Firestore (admin_settings/global)"
        actions={<Button icon={Save} onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save changes"}</Button>}
      />

      <div className="mt-6 grid grid-cols-1 xl:grid-cols-2 gap-4">
        <GlassCard className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-8 h-8 rounded-lg bg-ember-500/10 border border-ember-500/25 flex items-center justify-center text-ember-500">
              <Palette size={15} />
            </div>
            <h3 className="text-sm font-semibold text-ink-100">Organization</h3>
          </div>
          <div className="space-y-4">
            <Field label="Organization name">
              <Input value={orgName} onChange={(e: any) => setOrgName(e.target.value)} />
            </Field>
            <Field label="Support email">
              <Input type="email" value={supportEmail} onChange={(e: any) => setSupportEmail(e.target.value)} />
            </Field>
            <Field label="Timezone">
              <Select value={timezone} onChange={(e: any) => setTimezone(e.target.value)}>
                <option value="UTC">UTC</option>
                <option value="America/New_York">Eastern Time</option>
                <option value="America/Los_Angeles">Pacific Time</option>
                <option value="Asia/Kolkata">India Standard Time</option>
              </Select>
            </Field>
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-8 h-8 rounded-lg bg-ember-500/10 border border-ember-500/25 flex items-center justify-center text-ember-500">
              <Bell size={15} />
            </div>
            <h3 className="text-sm font-semibold text-ink-100">Notifications</h3>
          </div>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-ink-100">Email notifications</p>
                <p className="text-xs text-ink-500">Get notified about important admin events</p>
              </div>
              <Toggle checked={emailNotifs} onChange={setEmailNotifs} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-ink-100">Push notifications</p>
                <p className="text-xs text-ink-500">Browser push alerts for urgent items</p>
              </div>
              <Toggle checked={pushNotifs} onChange={setPushNotifs} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-ink-100">Weekly digest</p>
                <p className="text-xs text-ink-500">Summary of platform activity every Monday</p>
              </div>
              <Toggle checked={weeklyDigest} onChange={setWeeklyDigest} />
            </div>
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-8 h-8 rounded-lg bg-ember-500/10 border border-ember-500/25 flex items-center justify-center text-ember-500">
              <ShieldCheck size={15} />
            </div>
            <h3 className="text-sm font-semibold text-ink-100">Security</h3>
          </div>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-ink-100">Two-factor authentication</p>
              <p className="text-xs text-ink-500">Require a code at admin sign-in</p>
            </div>
            <Toggle checked={twoFactor} onChange={setTwoFactor} />
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-8 h-8 rounded-lg bg-ember-500/10 border border-ember-500/25 flex items-center justify-center text-ember-500">
              <Database size={15} />
            </div>
            <h3 className="text-sm font-semibold text-ink-100">Data source</h3>
          </div>
          <p className="text-sm text-ink-300 leading-relaxed mb-3">
            This admin panel is connected to Firestore via <code className="text-ember-400 bg-white/5 px-1.5 py-0.5 rounded">/api/admin/*</code> routes and <code className="text-ember-400 bg-white/5 px-1.5 py-0.5 rounded">src/lib/admin/services/*</code>.
          </p>
          <p className="text-xs text-ink-500">
            Changes to courses, skills, tasks, schedule, blogs, communities, users, leaderboard, and settings persist in Firestore.
          </p>
        </GlassCard>
      </div>
    </div>
  );
}
