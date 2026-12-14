---
title: "Why your WebSocket connection drops after 60 seconds"
description: "Works locally, dies in production after exactly a minute. The proxy idle timeout, why TCP keepalive does not save you, the heartbeat that does, and reconnecting without losing messages."
date: "2026-12-14"
id: 45
tags: ["Node.js", "Product engineering", "Realtime voice"]
---

It works on your laptop. In production the socket opens, sits there, and dies after about sixty seconds of quiet. Reconnect, and it dies again a minute later. The regularity is the clue: something with a default value is closing it, and the default is almost always 60 seconds.

That number comes from the proxy in front of your app. A load balancer, an nginx, a CDN edge: all of them track idle connections and close the ones that stop talking, because an idle socket is a file descriptor they are holding for nothing. AWS's application load balancer defaults to 60 seconds. So does nginx's `proxy_read_timeout`. Your app never sees a close, because the close happens to the connection in front of it.

## TCP keepalive is not the fix

The first instinct is to turn on TCP keepalive, and it does not solve this for two reasons.

The default is two hours (`net.ipv4.tcp_keepalive_time = 7200`), so the first probe goes out long after the proxy has already given up. And keepalive is a kernel-level feature: it keeps a connection between two hosts alive, but the proxy in the middle is not a party to it. The proxy is a separate TCP connection on each side, and it has its own idea of idle.

Keepalive is still worth enabling on servers, for the case where a peer disappears without a FIN. It just has nothing to do with the sixty-second drop.

## Send something the proxy can see

The fix is application-level traffic: a small message every 20 to 30 seconds, well inside the shortest timeout in the path. WebSocket has frames built for this.

```ts
// client
const ws = new WebSocket(url);
const heartbeat = setInterval(() => {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" }));
}, 25000);
ws.onclose = () => clearInterval(heartbeat);
```

```ts
// server
ws.on("message", (raw) => {
  const msg = JSON.parse(raw.toString());
  if (msg.type === "ping") return ws.send(JSON.stringify({ type: "pong" }));
  handle(msg);
});
```

Some stacks support protocol-level ping frames, and they are cheaper than JSON. Check your proxy's documentation before relying on them: some count any frame as activity, others count only data frames, and a heartbeat that the proxy does not count as traffic is a heartbeat that changes nothing.

Twenty to thirty seconds is the right interval. Fast enough to survive a 60-second timeout with one missed beat, slow enough that it costs nothing. Do not go below five seconds; you are paying for every frame in battery and in log volume, and it does not make the connection more reliable.

## The heartbeat is also how you detect a half-open connection

A mobile device that switches from Wi-Fi to cellular does not get a polite close. The socket stays open from the app's point of view and is dead from the server's, and nothing will tell you until the next write fails, which may be minutes later.

A heartbeat turns that into a signal. Track the last pong; if two intervals pass with nothing back, close the socket yourself and reconnect. That is what makes the difference between "the app feels broken" and "the app reconnected in three seconds".

```ts
let lastPong = Date.now();
ws.onmessage = (e) => {
  const msg = JSON.parse(e.data);
  if (msg.type === "pong") lastPong = Date.now();
};
setInterval(() => {
  if (Date.now() - lastPong > 70000) ws.close(); // forces the reconnect path
}, 5000);
```

## One catch that bites in browsers

Browsers throttle timers in background tabs. A tab that is not visible can have its timers slowed to roughly once a minute, which is exactly the interval you were relying on. The socket then dies while the tab is hidden, which is when people notice least and complain most.

Two options. Move the heartbeat to the server: the server pings every 25 seconds and the client answers. A server-side interval is not throttled. Or keep the client interval but treat visibility changes as a signal: send a ping immediately when the tab becomes visible again, and expect a reconnect if it was hidden for long.

Server-side heartbeat is the more robust choice when you control both ends. It also keeps working for clients that are not browsers, like a mobile app that was backgrounded.

## Reconnect like it is normal

A dropped socket is not an error state, it is the normal state of a long-lived connection on the internet. So the reconnect path deserves the same care as the happy path.

Back off with jitter, or every client reconnects in the same second after a deploy:

```ts
let attempt = 0;
function connect() {
  const ws = new WebSocket(url);
  ws.onopen = () => { attempt = 0; };
  ws.onclose = () => {
    const delay = Math.min(30000, 500 * 2 ** attempt++) * (0.5 + Math.random());
    setTimeout(connect, delay);
  };
}
```

Then make the reconnect resume rather than restart. Keep a cursor of the last message you processed, send it on reconnect, and let the server replay from there. Without it, every network blip becomes a gap in the conversation, and the user sees missing messages that you cannot reproduce.

Two more things that only show up in production. Do not keep per-connection state in process memory: a reconnect lands on whichever instance the load balancer picks, so either use sticky sessions or put the state in Redis. And dedupe on the client, because a replay after a reconnect will overlap with messages you already have.

## If it still drops, check these in order

1. **The proxy's idle timeout.** Read the config instead of guessing. Raise it if you control it, but do not raise it instead of adding a heartbeat.
2. **Buffering in the path.** A proxy that buffers responses will hold your messages until the buffer fills, which looks like a hang rather than a drop. WebSockets need the upgrade headers passed through and buffering off.
3. **A second proxy you forgot.** CDN to load balancer to nginx means three timeouts, and the shortest one wins.
4. **Connection limits.** Some proxies cap concurrent connections per IP or per instance, which shows up as drops under load, not after a fixed minute.
5. **Your ping is not actually running.** Log it. A heartbeat inside a component that unmounted, or behind a timer that a browser throttled, is a heartbeat that never fires.

## What I would tell someone starting today

1. **A silent connection is a closing connection.** If nothing crosses the wire for a minute, assume a proxy will end it.
2. **Ping every 20 to 30 seconds, from the server if you can.** Client timers get throttled in background tabs.
3. **Use the heartbeat as a liveness check.** Two missed pongs means reconnect now, not later.
4. **Reconnect with backoff and jitter.** And resume from a cursor so a blip does not lose messages.
5. **Keep connection state out of process memory.** The reconnect will not land on the same instance.

The sixty-second drop is not a bug in your code. It is the network doing its job, on a schedule you did not choose, and the fix is to keep the conversation going.
