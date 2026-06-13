import { v4 as uuidv4 } from "uuid";
import { clients, sessions } from "./state.js";
import { safeSend } from "./send.js";
import { isBlocked } from "./moderation.js";

/** @type {Map<string, { head: string|null, tail: string|null, size: number }>} */
const bucketQueues = new Map();

/** @type {Map<string, { id: string, prev: string|null, next: string|null, bucketKey: string }>} */
const bucketNodes = new Map();

/** @type {Map<string, string>} */
const clientBucket = new Map();

function bucketKey(country, gender) {
  return `${country}:${gender}`;
}

function getBucket(key) {
  let bucket = bucketQueues.get(key);
  if (!bucket) {
    bucket = { head: null, tail: null, size: 0 };
    bucketQueues.set(key, bucket);
  }
  return bucket;
}

function compatibleBucketKeys(country, gender) {
  const countries = country === "all" ? ["all"] : [country, "all"];
  const genders = gender === "all" ? ["all"] : [gender, "all"];
  const keys = new Set();
  for (const c of countries) {
    for (const g of genders) {
      keys.add(bucketKey(c, g));
    }
  }
  return [...keys];
}

function areCompatible(a, b) {
  if (a.country && b.country && a.country !== "all" && b.country !== "all" && a.country !== b.country) return false;
  if (a.gender && b.gender && a.gender !== "all" && b.gender !== "all" && a.gender !== b.gender) return false;
  return true;
}

function isValidQueueEntry(clientId) {
  const c = clients.get(clientId);
  return Boolean(c && c.ws.readyState === c.ws.OPEN && !c.partnerId);
}

function isQueueEligible(enqueuerId, candidateId) {
  if (enqueuerId === candidateId) return false;
  if (!isValidQueueEntry(candidateId)) return false;
  if (isBlocked(enqueuerId, candidateId)) return false;
  return true;
}

export function sweepStaleQueues() {
  for (const bucket of bucketQueues.values()) {
    while (bucket.head) {
      const headId = bucket.head;
      if (isValidQueueEntry(headId)) break;
      removeNode(headId);
    }
  }
}

function removeNode(clientId) {
  const node = bucketNodes.get(clientId);
  if (!node) return;

  const bucket = getBucket(node.bucketKey);
  if (node.prev) {
    const prevNode = bucketNodes.get(node.prev);
    if (prevNode) prevNode.next = node.next;
  } else {
    bucket.head = node.next;
  }

  if (node.next) {
    const nextNode = bucketNodes.get(node.next);
    if (nextNode) nextNode.prev = node.prev;
  } else {
    bucket.tail = node.prev;
  }

  bucket.size = Math.max(0, bucket.size - 1);
  bucketNodes.delete(clientId);
  clientBucket.delete(clientId);
}

function appendToBucket(clientId, key) {
  if (clientBucket.has(clientId) && bucketNodes.has(clientId)) return;

  if (clientBucket.has(clientId)) {
    clientBucket.delete(clientId);
  }

  const bucket = getBucket(key);
  const node = { id: clientId, prev: bucket.tail, next: null, bucketKey: key };
  bucketNodes.set(clientId, node);
  clientBucket.set(clientId, key);

  if (bucket.tail) {
    const tailNode = bucketNodes.get(bucket.tail);
    if (tailNode) tailNode.next = clientId;
  } else {
    bucket.head = clientId;
  }
  bucket.tail = clientId;
  bucket.size += 1;
}

function purgeInvalidFromBucket(key) {
  const bucket = getBucket(key);
  while (bucket.head) {
    const headId = bucket.head;
    if (isValidQueueEntry(headId)) break;
    removeNode(headId);
  }
}

function bucketPosition(clientId) {
  const key = clientBucket.get(clientId);
  if (!key) return 0;

  let pos = 0;
  let current = getBucket(key).head;
  while (current) {
    pos += 1;
    if (current === clientId) return pos;
    const node = bucketNodes.get(current);
    current = node?.next ?? null;
  }
  return 0;
}

function createMatch(aId, bId) {
  const a = clients.get(aId);
  const b = clients.get(bId);
  if (!a || !b) return false;

  removeNode(aId);
  removeNode(bId);

  const sessionId = uuidv4();
  a.partnerId = bId;
  b.partnerId = aId;
  a.sessionId = sessionId;
  b.sessionId = sessionId;
  sessions.set(sessionId, { a: aId, b: bId, startedAt: Date.now() });

  const initiatorId = aId < bId ? aId : bId;

  safeSend(aId, {
    type: "matched",
    partnerId: bId,
    sessionId,
    role: initiatorId === aId ? "initiator" : "responder",
  });
  safeSend(bId, {
    type: "matched",
    partnerId: aId,
    sessionId,
    role: initiatorId === bId ? "initiator" : "responder",
  });
  return true;
}

function tryMatchClient(clientId) {
  const c = clients.get(clientId);
  if (!c || c.partnerId) return false;

  const keys = compatibleBucketKeys(c.country, c.gender);

  for (const key of keys) {
    purgeInvalidFromBucket(key);
    const bucket = getBucket(key);
    let current = bucket.head;

    while (current) {
      const candidateId = current;
      const node = bucketNodes.get(current);
      current = node?.next ?? null;

      if (!isQueueEligible(clientId, candidateId)) continue;

      const candidate = clients.get(candidateId);
      if (!candidate || !areCompatible(c, candidate)) continue;

      return createMatch(clientId, candidateId);
    }
  }
  return false;
}

export function dequeue(clientId) {
  if (clientBucket.has(clientId)) removeNode(clientId);
}

export function totalQueued() {
  let total = 0;
  for (const bucket of bucketQueues.values()) total += bucket.size;
  return total;
}

export function enqueue(clientId) {
  const c = clients.get(clientId);
  if (!c) return;
  if (c.partnerId) return;

  const key = bucketKey(c.country, c.gender);

  if (!clientBucket.has(clientId)) {
    purgeInvalidFromBucket(key);
    appendToBucket(clientId, key);
  }

  if (tryMatchClient(clientId)) return;

  safeSend(clientId, {
    type: "queued",
    position: bucketPosition(clientId),
    bucket: key,
  });
}
