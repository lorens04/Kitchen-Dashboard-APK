import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || '';
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || '';
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@anakpanahkopi.co.id';

    if (!vapidPublicKey || !vapidPrivateKey) {
      throw new Error('VAPID secrets belum diatur di Supabase.');
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const { shift, staffName, date, alertItems } = await req.json();
    if (!Array.isArray(alertItems) || alertItems.length === 0) {
      return new Response(JSON.stringify({ sent: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    );

    const { data: subs, error } = await supabaseAdmin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth');

    if (error) throw error;

    const lines = alertItems
      .slice(0, 8)
      .map((it: { name: string; newStock: number; unit: string }) =>
        `${it.newStock <= 0 ? '🔴' : '🟡'} ${it.name}: sisa ${it.newStock} ${it.unit}`
      )
      .join('\n');

    const extra = alertItems.length > 8 ? `\n...dan ${alertItems.length - 8} barang lainnya.` : '';

    const payload = JSON.stringify({
      title: `⚠️ Stok Dapur Menipis/Habis (Shift ${shift || '-'})`,
      body: `${date || ''} • ${staffName || 'Staf'}\n${lines}${extra}`,
      url: '/',
    });

    let sent = 0;
    for (const sub of subs || []) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload
        );
        sent += 1;
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          await supabaseAdmin.from('push_subscriptions').delete().eq('id', sub.id);
        }
      }
    }

    return new Response(JSON.stringify({ sent }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
