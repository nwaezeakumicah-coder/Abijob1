self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "Abijob update", body: event.data ? event.data.text() : "You have a new notification." };
  }

  const title = typeof payload.title === "string" ? payload.title : "Abijob update";
  const body = typeof payload.body === "string" ? payload.body : "You have a new notification.";
  const target = typeof payload.href === "string" && payload.href.startsWith("/") && !payload.href.startsWith("//")
    ? payload.href
    : "/notifications";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: typeof payload.tag === "string" ? payload.tag : "abijob-notification",
      data: { href: target },
      badge: "/file.svg",
      renotify: false,
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const href = event.notification.data && typeof event.notification.data.href === "string"
    ? event.notification.data.href
    : "/notifications";
  const targetUrl = new URL(href, self.location.origin).href;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        if ("navigate" in client) await client.navigate(targetUrl);
        return client.focus();
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
  })());
});

self.addEventListener("pushsubscriptionchange", (event) => {
  // The next authenticated visit re-registers the device subscription.
  // This avoids attempting an unauthenticated write to the private database.
  event.waitUntil(self.registration.unregister());
});
