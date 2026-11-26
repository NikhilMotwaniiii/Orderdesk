'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck, Smartphone } from 'lucide-react';
import type { Address, Capabilities } from '@orderdesk/contracts';
import { api } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { ErrorPanel, Success } from '@/components/common/feedback';
const schema = z.object({
  customerName: z.string().min(2).max(120),
  addressLine1: z.string().min(3).max(200),
  addressLine2: z.string().max(200),
  landmark: z.string().max(120),
  city: z.string().min(2).max(80),
  state: z.string().min(2).max(80),
  postalCode: z.string().regex(/^[A-Za-z0-9 -]{3,16}$/),
  country: z.string().min(2).max(80),
});
type Fields = z.infer<typeof schema>;
export interface CustomerFields {
  customerName: string;
  mobileNumber: string;
  verificationProof: string;
  deliveryAddress?: Address;
}
export function CustomerCheckout({
  config,
  onComplete,
  onBack,
}: {
  config: Capabilities;
  onComplete: (value: CustomerFields) => void;
  onBack: () => void;
}) {
  const [mobile, setMobile] = useState('+919000000001'),
    [challenge, setChallenge] = useState(''),
    [code, setCode] = useState(''),
    [proof, setProof] = useState(''),
    [verifiedMobile, setVerifiedMobile] = useState(''),
    [error, setError] = useState<Error | null>(null),
    [busy, setBusy] = useState(false),
    [cooldown, setCooldown] = useState(0),
    [simulated, setSimulated] = useState('');
  const form = useForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: {
      customerName: '',
      addressLine1: '',
      addressLine2: '',
      landmark: '',
      city: '',
      state: '',
      postalCode: '',
      country: 'India',
    },
  });
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  const send = () =>
    run(async () => {
      const r = await api<{ challengeId: string }>('/verifications/mobile/send', {
        method: 'POST',
        body: JSON.stringify({ mobileNumber: mobile }),
      });
      setChallenge(r.challengeId);
      setCooldown(Date.now() + 30000);
      setCode('');
      setSimulated('');
    });
  const verify = () =>
    run(async () => {
      const r = await api<{ verificationProof: string; mobileNumber: string }>(
        '/verifications/mobile/verify',
        { method: 'POST', body: JSON.stringify({ challengeId: challenge, code }) },
      );
      setProof(r.verificationProof);
      setVerifiedMobile(r.mobileNumber);
    });
  const submit = form.handleSubmit((values) => {
    const { customerName, ...address } = values;
    onComplete({
      customerName,
      mobileNumber: verifiedMobile,
      verificationProof: proof,
      ...(config.deliveryDetails ? { deliveryAddress: address } : {}),
    });
  });
  return (
    <section className="panel checkout-panel">
      <div className="panel-heading">
        <div>
          <h2>{proof ? 'Customer & delivery' : 'Verify customer mobile'}</h2>
          <p>
            {proof
              ? 'Use synthetic customer details for this demonstration.'
              : 'Simulated verification. No real SMS will be sent.'}
          </p>
        </div>
        <ShieldCheck size={21} />
      </div>
      <div className="checkout-body">
        {error && <ErrorPanel error={error} />}
        <label className="field">
          Customer mobile number
          <div className="input-with-icon">
            <Smartphone size={16} />
            <input
              aria-label="Customer mobile number"
              value={mobile}
              disabled={busy}
              onChange={(e) => {
                setMobile(e.target.value);
                setProof('');
                setVerifiedMobile('');
                setChallenge('');
                setSimulated('');
              }}
              placeholder="+919000000001"
            />
          </div>
          <small>Include the country code. Synthetic demo: +919000000001.</small>
        </label>
        {!proof ? (
          <>
            <Button onClick={send} disabled={busy || !/^\+[1-9]\d{7,14}$/.test(mobile)}>
              {busy ? 'Working…' : 'Send verification code'}
            </Button>
            {challenge && (
              <div className="verification-code">
                <label className="field">
                  Six-digit code
                  <input
                    aria-label="Six-digit code"
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  />
                </label>
                <Button disabled={busy || code.length !== 6} onClick={verify}>
                  Verify mobile
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      if (Date.now() < cooldown)
                        throw new Error(
                          'Wait 30 seconds after the previous code before resending.',
                        );
                      await api('/verifications/mobile/resend', {
                        method: 'POST',
                        body: JSON.stringify({ challengeId: challenge }),
                      });
                      setCooldown(Date.now() + 30000);
                      setCode('');
                      setSimulated('');
                    })
                  }
                >
                  Resend code
                </Button>
                {config.mockInspection && (
                  <Button
                    variant="ghost"
                    onClick={() =>
                      run(async () => {
                        const r = await api<{ code: string }>(
                          `/verifications/mobile/${challenge}/mock-delivery`,
                        );
                        setSimulated(r.code);
                      })
                    }
                  >
                    Open simulated inbox
                  </Button>
                )}
                {simulated && (
                  <div className="notice notice-info">
                    Development inbox: <strong>{simulated}</strong> · No SMS was sent.
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <Success>Mobile verified: {verifiedMobile}. Proof is valid for five minutes.</Success>
            <form
              onSubmit={
                config.deliveryDetails
                  ? submit
                  : (e) => {
                      e.preventDefault();
                      const name = form.getValues('customerName');
                      if (name.length >= 2)
                        onComplete({
                          customerName: name,
                          mobileNumber: verifiedMobile,
                          verificationProof: proof,
                        });
                      else
                        form.setError('customerName', {
                          message: 'Enter at least two characters.',
                        });
                    }
              }
            >
              <label className="field">
                Customer full name
                <input autoComplete="off" {...form.register('customerName')} />
                {form.formState.errors.customerName && (
                  <small className="field-error">Enter the customer full name.</small>
                )}
              </label>
              {config.deliveryDetails && (
                <div className="address-grid">
                  {[
                    { name: 'addressLine1', label: 'Address line 1', wide: true },
                    { name: 'addressLine2', label: 'Address line 2 (optional)', wide: true },
                    { name: 'landmark', label: 'Landmark (optional)', wide: true },
                    { name: 'city', label: 'City' },
                    { name: 'state', label: 'State' },
                    { name: 'postalCode', label: 'Postal code' },
                    { name: 'country', label: 'Country' },
                  ].map((f) => (
                    <label key={f.name} className={`field ${f.wide ? 'field-wide' : ''}`}>
                      {f.label}
                      <input autoComplete="off" {...form.register(f.name as keyof Fields)} />
                      {form.formState.errors[f.name as keyof Fields] && (
                        <small className="field-error">Check this field.</small>
                      )}
                    </label>
                  ))}
                </div>
              )}
              <div className="dialog-actions">
                <Button type="button" variant="outline" onClick={onBack}>
                  Back to products
                </Button>
                <Button type="submit">Review order</Button>
              </div>
            </form>
          </>
        )}{' '}
        {!proof && (
          <div className="dialog-actions">
            <Button variant="outline" onClick={onBack}>
              Back to products
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
