self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  event.waitUntil(self.registration.showNotification(data.title || "Abijob Admin alert", {
    body: data.body || "A platform activity needs your attention.",
    icon: "/favicon.ico",
    badge: "/favicon.ico",
    tag: data.id || "abijob-admin-notification",
    renotify: true,
    data: { href: data.href || "/dashboard" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const href = event.notification.data?.href || "/dashboard";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        await client.focus();
        if ("navigate" in client) await client.navigate(new URL(href, self.location.origin).href);
        return;
      }
    }
    await self.clients.openWindow(new URL(href, self.location.origin).href);
  })());
});
