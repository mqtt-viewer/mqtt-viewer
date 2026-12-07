import { get, writable, type Writable } from "svelte/store";
import connections from "@/stores/connections";
import defaultSorts from "@/stores/default-sorts";
import env from "@/stores/env";
import panelSizes from "@/stores/panel-sizes";
import subscriptions from "@/stores/subscriptions";
import tabs from "@/stores/tabs";
import { createSelectedTopicStore } from "@/views/Connection/DataView/stores/selected-topic-store";
import { createChartSeriesStore } from "@/views/Connection/DataView/components/SelectedTopicPanel/components/Chart/chart-series-store";
import { payloadTree } from "@/views/Connection/DataView/components/SelectedTopicPanel/components/Chart/payload-fields";
import { createExpandedTopicsStore } from "@/views/Connection/DataView/components/MqttDataPanel/stores/expanded-topics";
import { createHighlightedMqttTopicsStore } from "@/views/Connection/DataView/components/MqttDataPanel/stores/highlighted-topics";
import { createSearchStore } from "@/views/Connection/DataView/components/MqttDataPanel/stores/search";
import { createSortStore } from "@/views/Connection/DataView/components/MqttDataPanel/stores/sort";
import type {
  PinnedTopics,
  PinnedTopicsChangeListener,
} from "@/views/Connection/DataView/stores/pinned-topics";
import { createPinnedExpansionStore } from "@/views/Connection/DataView/stores/pinned-expansion";

const now = Date.now();

/**
 * A PinnedTopicsStore that starts from a fixed list and keeps its pins in
 * memory. Same interface as the real one, so stories stay interactive
 * (pinning and unpinning update the view), without touching the Wails
 * bindings or the database behind them.
 */
export const createStaticPinnedTopicsStore = (topics: string[] = []) => {
  const snapshot = (order: string[]): PinnedTopics => ({
    order,
    set: new Set(order),
  });
  let current = snapshot(topics);
  const { subscribe, set } = writable<PinnedTopics>(current);

  const apply = (order: string[]) => {
    current = snapshot(order);
    set(current);
  };

  const listeners = new Set<PinnedTopicsChangeListener>();
  const onChange = (listener: PinnedTopicsChangeListener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const notify = (change: Parameters<PinnedTopicsChangeListener>[0]) => {
    for (const listener of listeners) listener(change, current.order);
  };

  const pin = (topic: string) => {
    if (current.set.has(topic)) return;
    apply([...current.order, topic]);
    notify({ kind: "pin", topic });
  };
  const unpin = (topic: string) => {
    if (!current.set.has(topic)) return;
    apply(current.order.filter((t) => t !== topic));
    notify({ kind: "loaded" });
  };
  const toggle = (topic: string) =>
    current.set.has(topic) ? unpin(topic) : pin(topic);
  const unpinAll = () => {
    apply([]);
    notify({ kind: "loaded" });
  };
  const isPinned = (topic: string) => current.set.has(topic);

  return { subscribe, pin, unpin, toggle, unpinAll, isPinned, onChange };
};

export const mockEventSet = {
  mqttConnected: "storybook:mqttConnected",
  mqttDisconnected: "storybook:mqttDisconnected",
  mqttConnecting: "storybook:mqttConnecting",
  mqttReconnecting: "storybook:mqttReconnecting",
  mqttClientError: "storybook:mqttClientError",
  mqttMessages: "storybook:mqttMessages",
  mqttLatency: "storybook:mqttLatency",
  mqttClearHistory: "storybook:mqttClearHistory",
  mqttLogs: "storybook:mqttLogs",
  protoStateChanged: "storybook:protoStateChanged",
};

export const mockSubscriptions = [
  {
    id: 1,
    createdAt: new Date(now - 900000).toISOString(),
    updatedAt: new Date(now - 600000).toISOString(),
    connectionId: 1,
    topic: "factory/line/+/temperature",
    qos: 1,
  },
  {
    id: 2,
    createdAt: new Date(now - 800000).toISOString(),
    updatedAt: new Date(now - 500000).toISOString(),
    connectionId: 1,
    topic: "devices/+/state",
    qos: 0,
  },
];

export const mockConnectionDetails = {
  id: 1,
  createdAt: new Date(now - 1200000).toISOString(),
  updatedAt: new Date(now - 600000).toISOString(),
  name: "Local broker",
  mqttVersion: "5",
  hasCustomClientId: true,
  clientId: "mqtt-viewer-storybook",
  protocol: "mqtt",
  host: "localhost",
  port: 1883,
  websocketPath: "/mqtt",
  username: "demo",
  password: "demo",
  isProtoEnabled: true,
  // Display only (the "Imported from ..." line): matches the initial mock
  // proto-import state in app.ts's storybook mock, and ChooseDirectory's
  // mock return value, so picking a folder in a running ProtoSection story
  // resolves to the same "imported" state as this default.
  protoRegDir: "/Users/sam/certs",
  isCertsEnabled: false,
  skipCertVerification: false,
  certCa: "",
  certClient: "",
  certClientKey: "",
  subscriptions: mockSubscriptions,
  lastConnectedAt: new Date(now - 300000),
  customIconSeed: "storybook-local-broker",
  groupId: null,
  filterHistories: [
    {
      id: 1,
      connectionId: 1,
      text: "factory/line",
      lastUsed: new Date(now - 30000).toISOString(),
    },
  ],
  publishHistories: [],
  debugLoggingEnabled: false,
};

export const mockConnection = {
  connectionDetails: mockConnectionDetails,
  connectionString: "mqtt://localhost:1883",
  isConnected: true,
  eventSet: mockEventSet,
  connectionState: "connected",
  showDataPageWhileDisconnected: true,
  firstConnectedThisSessionAtMs: now - 600000,
  latencyMs: 28,
};

export const mockDisconnectedConnection = {
  ...mockConnection,
  connectionDetails: {
    ...mockConnectionDetails,
    id: 2,
    name: "Staging broker",
    host: "staging.example.com",
    customIconSeed: "storybook-staging-broker",
  },
  connectionString: "mqtts://staging.example.com:8883",
  isConnected: false,
  connectionState: "disconnected",
  latencyMs: undefined,
};

export const mockConnections = [mockConnection, mockDisconnectedConnection];

export const mockHeaders = {
  correlationData: "c3Rvcnlib29r",
  contentType: "application/json",
  responseTopic: "factory/line/command-response",
  payloadFormat: 1,
  messageExpiry: 60,
  subscriptionIdentifier: 12,
  topicAlias: 1,
  userProperties: {
    source: "storybook",
    priority: "normal",
  },
};

export const mockMqttMessages = [
  {
    id: "message-1",
    topic: "factory/line/temperature",
    payload: "eyJ0ZW1wIjoyMS40LCJ1bml0IjoiQyJ9",
    qos: 1,
    retain: false,
    properties: mockHeaders,
    timeMs: now - 120000,
    middlewareProperties: { IsDecodedProto: false },
  },
  {
    id: "message-2",
    topic: "factory/line/humidity",
    payload: "eyJodW1pZGl0eSI6NDIuOH0=",
    qos: 0,
    retain: true,
    properties: mockHeaders,
    timeMs: now - 60000,
    middlewareProperties: { IsDecodedProto: true },
  },
];

export const mockSparklinePoints = Array.from({ length: 30 }, (_, i) => ({
  t: now - (29 - i) * 2000,
  v: 40 + i * 1.5 + Math.sin(i / 2) * 6,
}));

// --- Sparkplug tree fixtures --------------------------------------------------

type SpMetric = import("@/views/Connection/DataView/components/MqttDataPanel/stores/sparkplug-tree-store").SparkplugMetric;
type SpNode = import("@/views/Connection/DataView/components/MqttDataPanel/stores/sparkplug-tree-store").SparkplugNode;
type SpDevice = import("@/views/Connection/DataView/components/MqttDataPanel/stores/sparkplug-tree-store").SparkplugDevice;
type SpState = import("@/views/Connection/DataView/components/MqttDataPanel/stores/sparkplug-tree-store").SparkplugTreeState;

const spMetric = (
  name: string,
  typeName: string,
  value: string,
  ageMs: number,
  over: Partial<SpMetric> = {}
): SpMetric => ({
  name,
  placeholder: false,
  typeName,
  value,
  valueRaw: value,
  lastSeenMs: now - ageMs,
  payloadTsMs: now - ageMs,
  topic: "spBv1.0/EnergyCo/NDATA/substation-7",
  ...over,
});

const spNode = (over: Partial<SpNode> & { name: string }): SpNode => ({
  group: "EnergyCo",
  status: "online",
  online: true,
  seqOk: true,
  metricCount: over.metrics?.length ?? 0,
  lastSeenMs: now - 2000,
  hasBirth: true,
  verified: true,
  birthAtMs: now - 45 * 60_000,
  metrics: [],
  devices: [],
  placeholderCount: 0,
  storm: false,
  ...over,
});

const spDevice = (over: Partial<SpDevice> & { name: string }): SpDevice => ({
  status: "online",
  online: true,
  hasBirth: true,
  verified: true,
  birthAtMs: now - 45 * 60_000,
  metrics: [],
  lastSeenMs: now - 1000,
  placeholderCount: 0,
  awaitingBirth: false,
  ...over,
});

const mockSubstation7 = spNode({
  name: "substation-7",
  bdSeq: 3,
  metricCount: 5,
  metrics: [
    spMetric("Amps/L1", "Float", "13.2", 2000, { unit: "A" }),
    spMetric("Breaker/State", "Boolean", "true", 6 * 60_000),
    spMetric("Harmonics/L1", "FloatArray", "[0.8, 0.31, 0.12, 0.05]", 40_000, {
      valueRaw: "[0.8,0.31,0.12,0.05]",
    }),
    spMetric("Volts/L1", "Float", "239.9", 2000, { unit: "V" }),
    spMetric("Volts/L2", "Float", "240.1", 2000, {
      unit: "V",
      quality: "bad",
      qualityCode: 0,
    }),
  ],
  devices: [
    spDevice({
      name: "meter-01",
      metrics: [
        spMetric("Energy/Demand", "Float", "3.2", 1000, { isHistorical: true, unit: "kW" }),
        spMetric("Energy/kWh", "Double", "152340.5", 1000, { unit: "kWh" }),
        spMetric("Offset", "Int32", "-5", 1000),
      ],
    }),
  ],
});

export const mockSparkplugTreeState: SpState = {
  hasSparkplug: true,
  connected: true,
  replaying: false,
  hosts: [
    { hostId: "scada-primary", online: true, sinceMs: now - 45 * 60_000 },
  ],
  groups: [
    {
      name: "EnergyCo",
      nodes: [
        spNode({
          name: "substation-4",
          bdSeq: 7,
          seqOk: false,
          lastSeqGap: { expected: 41, got: 44 },
          storm: true,
          birthAtMs: now - 30 * 60_000,
          lastSeenMs: now - 4000,
          metrics: [spMetric("Feeder/Load", "Float", "82.4", 4000, { unit: "%" })],
        }),
        mockSubstation7,
        spNode({
          name: "substation-9",
          status: "offline",
          online: false,
          bdSeq: 1,
          hasBirth: false,
          birthAtMs: now - 90 * 60_000,
          lastSeenMs: now - 12 * 60_000,
          deathAtMs: now - 12 * 60_000,
          metrics: [
            spMetric("Temp/Cabinet", "Int32", "null", 12 * 60_000, {
              isNull: true,
              valueRaw: "null",
            }),
            spMetric("Volts/L1", "Float", "238.2", 12 * 60_000, { unit: "V" }),
          ],
        }),
      ],
    },
  ],
  warnings: [
    {
      group: "EnergyCo",
      node: "substation-4",
      text: "seq gap (expected 41, got 44)",
      timeMs: now - 8 * 60_000,
      kind: "seq-gap" as const,
    },
    {
      group: "EnergyCo",
      node: "substation-4",
      text: "6 rebirths in 90s, possible duplicate client id",
      timeMs: now - 3 * 60_000,
      kind: "rebirth-storm" as const,
    },
  ],
  warningCount: 2,
  nowMs: now,
};

export const mockSparkplugTreeStateEmpty: SpState = {
  hasSparkplug: true,
  connected: true,
  replaying: false,
  hosts: [],
  groups: [],
  warnings: [],
  warningCount: 0,
  nowMs: now,
};

// Connected mid-session: nodes are live but no births have been seen, so
// their metrics carry aliases only.
export const mockSparkplugTreeStateUnresolved: SpState = {
  ...mockSparkplugTreeStateEmpty,
  groups: [
    {
      name: "EnergyCo",
      nodes: [
        spNode({
          name: "substation-2",
          hasBirth: false,
          verified: false,
          birthAtMs: undefined,
          lastSeenMs: now - 3000,
          placeholderCount: 2,
          metrics: [
            spMetric("alias_3", "", "239.4", 3000, { placeholder: true }),
            spMetric("alias_5", "", "12.9", 3000, { placeholder: true }),
          ],
        }),
        spNode({
          name: "substation-3",
          hasBirth: false,
          verified: false,
          birthAtMs: undefined,
          lastSeenMs: now - 1000,
          placeholderCount: 1,
          metrics: [spMetric("alias_1", "", "48.2", 1000, { placeholder: true })],
        }),
      ],
    },
  ],
};

// Back after a connection drop: names are carried over and not yet
// confirmed, one node has been heard from and the rest are unknown.
export const mockSparkplugTreeStateReconnected: SpState = {
  ...mockSparkplugTreeState,
  droppedAtMs: now - 60_000,
  warnings: [],
  warningCount: 0,
  groups: [
    {
      name: "EnergyCo",
      nodes: [
        spNode({ ...mockSubstation7, verified: false }),
        spNode({
          name: "substation-8",
          status: "unknown",
          online: false,
          verified: false,
          lastSeenMs: now - 90_000,
          metrics: [spMetric("Volts/L1", "Float", "239.1", 90_000, { unit: "V" })],
          devices: [
            spDevice({
              name: "meter-02",
              status: "unknown",
              online: false,
              hasBirth: false,
              verified: false,
              awaitingBirth: true,
            }),
          ],
        }),
      ],
    },
  ],
};

export const mockSparkplugTreeStateDisconnected: SpState = {
  ...mockSparkplugTreeStateReconnected,
  connected: false,
  nowMs: now - 60_000,
};

export const mockSparkplugTreeStateHostOffline: SpState = {
  ...mockSparkplugTreeState,
  hosts: [
    { hostId: "scada-primary", online: false, sinceMs: now - 5 * 60_000 },
  ],
};

export const mockSparkplugNodeRow = {
  kind: "node" as const,
  key: "EnergyCo/substation-7",
  id: "EnergyCo/substation-7",
  index: 1,
  levelCount: 1,
  isExpanded: true,
  node: mockSubstation7,
};

export const mockSparkplugMetricRow = {
  kind: "metric" as const,
  key: "EnergyCo/substation-7",
  id: "m\u0000EnergyCo/substation-7\u0000Volts/L1",
  index: 5,
  levelCount: 2,
  isExpanded: false,
  node: mockSubstation7,
  metric: mockSubstation7.metrics[3],
};

// --- Broker Status window fixtures -----------------------------------------
// A mock BrokerStatusStore (a writable with the BrokerStatusState shape plus
// no-op lifecycle/reload methods) so BrokerStatusView stories can render rich
// states without a live broker.

// Deterministic pseudo-noise in [-1, 1] from an integer seed. Hash-of-sine so
// every story render is identical (no Math.random at module scope) while each
// tile gets its own texture.
const pnoise = (n: number) => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};

type SparkShape = "steady" | "ramp" | "bursty" | "wave";

// Per-tile sample series with a distinct, realistic silhouette: `steady` sits
// flat with light jitter (gauges like client counts), `ramp` trends upward
// (message rates warming up), `bursty` spikes intermittently (byte throughput),
// `wave` oscillates smoothly (observed rates). `seed` decorrelates tiles that
// share a shape so no two sparklines look identical.
const brokerSparkline = (
  base: number,
  amp: number,
  shape: SparkShape = "wave",
  seed = 0
) =>
  Array.from({ length: 30 }, (_, i) => {
    const j = i + seed * 31;
    let v: number;
    switch (shape) {
      case "steady":
        v = base + pnoise(j) * amp * 0.35;
        break;
      case "ramp":
        v = base + (i / 29) * amp * 1.6 + pnoise(j) * amp * 0.25;
        break;
      case "bursty": {
        const spike =
          pnoise(j) > 0.55 ? Math.abs(pnoise(j * 5)) * amp * 2.2 : 0;
        v = base + Math.abs(pnoise(j * 3)) * amp * 0.3 + spike;
        break;
      }
      case "wave":
      default:
        v = base + Math.sin(i / 3 + seed) * amp + pnoise(j) * amp * 0.18;
        break;
    }
    return { t: now - (29 - i) * 2000, v: Math.max(0, v) };
  });

type MockBrokerTile = {
  key: string;
  label: string;
  unit?: string;
  tooltip?: string;
  computed?: boolean;
  valueKind?: "number" | "text" | "empty";
  value?: number | null;
  text?: string | null;
  display?: string;
  isDuration?: boolean;
  samples?: { t: number; v: number }[];
};

const brokerTile = (t: MockBrokerTile) => ({
  key: t.key,
  label: t.label,
  unit: t.unit,
  tooltip: t.tooltip,
  computed: t.computed ?? false,
  valueKind: t.valueKind ?? "number",
  value: t.value ?? null,
  text: t.text ?? null,
  display: t.display ?? "",
  isDuration: t.isDuration ?? false,
  samples: t.samples ?? [],
});

const observedTiles = () => [
  brokerTile({
    key: "observed_msg_rate",
    label: "Observed msg/s",
    computed: true,
    tooltip: "Measured by this client across its subscriptions",
    value: 36.5,
    display: "36.5",
    samples: brokerSparkline(30, 9, "wave", 5),
  }),
  brokerTile({
    key: "observed_byte_rate",
    label: "Observed bytes/s",
    computed: true,
    tooltip: "Measured by this client across its subscriptions",
    value: 3400,
    display: "3.4k",
    samples: brokerSparkline(3200, 700, "bursty", 6),
  }),
];

// v2: the reclassified builtins (msg_rate_in/out, uptime, version) are `hidden`
// and no longer render as gauge tiles — they feed the hero and facts row via
// metricByKey. The mock grid mirrors what BrokerStatusView actually renders:
// the surviving gauges, the observed computed tiles, and the custom tile.
export const mockBrokerTilesPopulated = [
  brokerTile({
    key: "clients_connected",
    label: "Connected clients",
    value: 17,
    display: "17",
    samples: brokerSparkline(15, 3, "steady", 1),
  }),
  brokerTile({
    key: "bytes_rate_in",
    label: "Bytes/s in",
    value: 48200,
    display: "48.2k",
    samples: brokerSparkline(46000, 6000, "bursty", 4),
  }),
  brokerTile({
    key: "bytes_rate_out",
    label: "Bytes/s out",
    value: 61300,
    display: "61.3k",
    samples: brokerSparkline(58000, 7000, "bursty", 8),
  }),
  brokerTile({
    key: "subscriptions",
    label: "Subscriptions",
    value: 126,
    display: "126",
  }),
  brokerTile({
    key: "retained",
    label: "Retained msgs",
    value: 89,
    display: "89",
  }),
  ...observedTiles(),
  brokerTile({
    key: "custom:factory/line/temp#",
    label: "Line temp",
    unit: "°C",
    value: 21.4,
    display: "21.4 °C",
    samples: brokerSparkline(21, 1.5, "wave", 7),
  }),
];

// --- v2 state-field fixtures ------------------------------------------------

type MockSnapshot = import("@/views/BrokerStatusWindow/broker-status-store").MetricSnapshot;

const snap = (
  key: string,
  opts: Partial<Omit<MockSnapshot, "key">> = {}
): MockSnapshot => ({
  key,
  value: opts.value ?? null,
  text: opts.text ?? null,
  isDuration: opts.isDuration ?? false,
  samples: opts.samples ?? [],
  lastTimeMs: opts.lastTimeMs ?? now,
  hidden: opts.hidden ?? true,
});

// Sparse broker rate samples: one point per ~10 s across the last 5 min, so the
// hero's in/out lines read as the sparse points a $SYS republisher produces.
const brokerHeroSamples = (base: number, amp: number, seed: number) =>
  Array.from({ length: 30 }, (_, i) => ({
    t: now - (29 - i) * 10_000,
    v: Math.max(0, base + Math.sin(i / 4 + seed) * amp + pnoise(i + seed * 17) * amp * 0.2),
  }));

// Settled per-second client-observed msgs/s across the last ~2 min.
export const mockObservedSeries = () =>
  Array.from({ length: 120 }, (_, i) => ({
    t: now - (119 - i) * 1000,
    v: Math.max(0, 36 + Math.sin(i / 9) * 8 + pnoise(i * 3) * 3),
  }));

// Every metric's snapshot keyed by registry id, including the hidden ones that
// feed the hero, facts row and derived tiles.
export const mockMetricByKey = (): Map<string, MockSnapshot> =>
  new Map<string, MockSnapshot>([
    ["version", snap("version", { text: "mosquitto 2.0.18", lastTimeMs: now - 60_000 })],
    ["uptime", snap("uptime", { value: 273600, isDuration: true, lastTimeMs: now - 2000 })],
    ["clients_connected", snap("clients_connected", { value: 17, hidden: false, samples: brokerSparkline(15, 3, "steady", 1) })],
    ["clients_disconnected", snap("clients_disconnected", { value: 6 })],
    ["clients_expired", snap("clients_expired", { value: 2 })],
    ["avg_msg_size", snap("avg_msg_size", { value: 312 })],
    ["msg_rate_in", snap("msg_rate_in", { value: 842, samples: brokerHeroSamples(820, 120, 2) })],
    ["msg_rate_out", snap("msg_rate_out", { value: 1180, samples: brokerHeroSamples(1100, 160, 3) })],
    ["msg_rate_in_5min", snap("msg_rate_in_5min", { value: 810 })],
    ["msg_rate_in_15min", snap("msg_rate_in_15min", { value: 790 })],
    ["msg_rate_out_5min", snap("msg_rate_out_5min", { value: 1150 })],
    ["msg_rate_out_15min", snap("msg_rate_out_15min", { value: 1120 })],
  ]);

type MockHealthChip = import("@/views/BrokerStatusWindow/health").HealthChip;

// Health chips spanning every rendered state: a filled-error problem, a
// filled-warning attention, an outline-dot ok, and the two dotless
// informational chips (heap folds in its peak).
export const mockHealthChips = (): MockHealthChip[] => [
  { id: "drops", label: "Drops", level: "problem", informational: false, qualifier: "rising", value: 12.4, detail: null, since: now - 30_000, stale: false, render: true },
  { id: "backlog", label: "Delivery backlog", level: "attention", informational: false, qualifier: "rising", value: 340, detail: null, since: now - 15_000, stale: false, render: true },
  { id: "store", label: "Store", level: "ok", informational: false, qualifier: "", value: 1280, detail: null, since: now - 60_000, stale: false, render: true },
  { id: "heap", label: "Heap", level: null, informational: true, qualifier: "", value: 8_600_000, detail: 9_100_000, since: now, stale: false, render: true },
  { id: "churn", label: "Churn", level: null, informational: true, qualifier: "", value: 3.2, detail: null, since: now, stale: false, render: true },
];

// Broker facts as the health strip prints them, matching the metricByKey
// fixture above so a strip story and a view story read the same broker.
export const mockBrokerFacts =
  (): import("@/views/BrokerStatusWindow/sys-metrics").BrokerFacts => ({
    version: "mosquitto 2.0.18",
    uptimeSeconds: 273600,
    clientsConnected: 17,
    clientsDisconnected: 6,
    clientsExpired: 2,
    avgMsgSize: 312,
  });

type MockLoudestState = import("@/views/BrokerStatusWindow/broker-status-store").LoudestState;

// Loudest-topics view model: six rows (one deliberately long, to exercise the
// middle-ellipsis + tooltip) and a non-zero overflow footer.
export const mockLoudest = (): MockLoudestState => ({
  rows: [
    { topic: "factory/line/1/temperature", msgPerSec: 128.4, bytesPerSec: 5120 },
    { topic: "factory/line/2/temperature", msgPerSec: 96.1, bytesPerSec: 3980 },
    { topic: "devices/sensor/44/state", msgPerSec: 62.7, bytesPerSec: 2510 },
    { topic: "telemetry/region/eu-west/gateway/07/metrics", msgPerSec: 40.3, bytesPerSec: 8800 },
    { topic: "home/livingroom/thermostat", msgPerSec: 22.0, bytesPerSec: 610 },
    { topic: "app/status", msgPerSec: 8.5, bytesPerSec: 210 },
  ],
  overflowTopics: 12,
  overflowMsgPerSec: 34.2,
  collecting: false,
});

export const mockBrokerLatestByTopic = () =>
  new Map<string, { value: string; timeMs: number }>([
    ["$SYS/broker/clients/connected", { value: "17", timeMs: now - 4000 }],
    ["$SYS/broker/clients/total", { value: "24", timeMs: now - 4000 }],
    [
      "$SYS/broker/load/messages/received/1min",
      { value: "50510.30", timeMs: now - 3000 },
    ],
    [
      "$SYS/broker/load/messages/sent/1min",
      { value: "70810.10", timeMs: now - 3000 },
    ],
    ["$SYS/broker/subscriptions/count", { value: "126", timeMs: now - 5000 }],
    [
      "$SYS/broker/retained messages/count",
      { value: "89", timeMs: now - 8000 },
    ],
    ["$SYS/broker/uptime", { value: "273600 seconds", timeMs: now - 2000 }],
    [
      "$SYS/broker/version",
      { value: "mosquitto version 2.0.18", timeMs: now - 60000 },
    ],
    ["$SYS/broker/bytes/received", { value: "8123400", timeMs: now - 3000 }],
    ["$SYS/broker/bytes/sent", { value: "9910233", timeMs: now - 3000 }],
  ]);

type MockBrokerState = {
  tiles: ReturnType<typeof brokerTile>[];
  latestByTopic: Map<string, { value: string; timeMs: number }>;
  connected: boolean;
  everConnected: boolean;
  trendFloorMs: number;
  sysEverSeen: boolean;
  windowOpenedAt: number;
  // v2 state fields consumed by the hero, health strip, loudest topics and
  // facts row.
  metricByKey: Map<string, import("@/views/BrokerStatusWindow/broker-status-store").MetricSnapshot>;
  rangeMinutes: number;
  learnedIntervalMs: number;
  sysLastSeenMs: number;
  observedSeries: import("@/views/BrokerStatusWindow/broker-status-store").SparklineSample[];
  // Minute-grain hero series, set only on ranges longer than the second-grain
  // buffers cover. Null here: the stories all sit inside that window.
  longSeries: Map<string, import("@/views/BrokerStatusWindow/broker-status-store").SparklineSample[]> | null;
  loudest: import("@/views/BrokerStatusWindow/broker-status-store").LoudestState;
  health: import("@/views/BrokerStatusWindow/health").HealthChip[];
};

export const createMockBrokerStatusStore = (
  overrides: Partial<MockBrokerState> = {},
  connectionId = 1
) => {
  const state: MockBrokerState = {
    tiles: mockBrokerTilesPopulated,
    latestByTopic: mockBrokerLatestByTopic(),
    connected: true,
    everConnected: true,
    trendFloorMs: 0,
    sysEverSeen: true,
    windowOpenedAt: now,
    metricByKey: mockMetricByKey(),
    rangeMinutes: 5,
    learnedIntervalMs: 10_000,
    sysLastSeenMs: now - 3000,
    observedSeries: mockObservedSeries(),
    longSeries: null,
    loudest: mockLoudest(),
    health: mockHealthChips(),
    ...overrides,
  };
  const { subscribe } = writable<MockBrokerState>(state);
  return {
    subscribe,
    init: asyncNoop,
    reloadMappings: async () => [],
    destroy: noop,
    snapshot: () => state,
    setRange: noop,
    topicRingSize: () => 0,
    topicMinuteRingSize: () => 0,
    connectionId,
  };
};

export const createMockBrokerStatusEmptyStore = () =>
  createMockBrokerStatusStore({
    // No $SYS ever seen: the observed tiles (client-measured) still populate, the
    // v1 empty card carries the explanation, and the hero shows the promoted
    // solid observed line. No health chips, no facts, empty loudest table.
    tiles: [...observedTiles()],
    latestByTopic: new Map(),
    sysEverSeen: false,
    windowOpenedAt: now - 20000,
    metricByKey: new Map(),
    observedSeries: mockObservedSeries(),
    // The client IS receiving traffic (observed tiles show a rate), so the
    // loudest table must have rows too; an empty table next to a live
    // observed rate is an impossible state (review cycle 4).
    loudest: mockLoudest(),
    health: [],
  });

export const createMockBrokerStatusDisconnectedStore = () =>
  createMockBrokerStatusStore({ connected: false }, 2);

export const mockMqttData = {
  factory: {
    subtopicCount: 1,
    messageCount: 3,
    topic: "factory",
    latestMessageTime: new Date(now - 60000),
    isDecodedProto: false,
    children: {
      line: {
        subtopicCount: 2,
        messageCount: 3,
        topic: "factory/line",
        latestMessageTime: new Date(now - 60000),
        isDecodedProto: false,
        children: {
          temperature: {
            subtopicCount: 0,
            messageCount: 2,
            topic: "factory/line/temperature",
            latestMessageTime: new Date(now - 120000),
            message: '{"temp":21.4,"unit":"C"}',
            isDecodedProto: false,
            children: {},
          },
          humidity: {
            subtopicCount: 0,
            messageCount: 1,
            topic: "factory/line/humidity",
            latestMessageTime: new Date(now - 60000),
            message: '{"humidity":42.8}',
            isDecodedProto: true,
            protoDescriptorName: "mqtt.viewer.HumidityReading",
            children: {},
          },
        },
      },
    },
  },
};

export const mockPublishHistory = [
  {
    id: 1,
    connectionId: 1,
    topic: "factory/line/command",
    payload: '{"setPoint":22}',
    qos: 1,
    retain: false,
    encoding: "none",
    format: "json",
    userProperties: '{"source":"storybook"}',
    headerContentType: "application/json",
    headerPayloadFormatIndicator: true,
    publishedAt: new Date(now - 90000).toISOString(),
  },
];

// Also feeds the Storybook Wails mock's proto-state responses
// (.storybook/mocks/bindings/mqtt-viewer/backend/app/app.ts).
export const mockLoadedProtoFiles = {
  "/workspace/protos/sparkplug/spBv1.proto": [
    "org.eclipse.tahu.protobuf.Payload",
    "org.eclipse.tahu.protobuf.Payload.Metric",
  ],
  "/workspace/protos/custom/device.proto": ["mqtt.viewer.DeviceState"],
};

const noop = () => {};
const asyncNoop = async () => {};

let storesInitialized = false;

export const initializeStorybookStores = () => {
  if (storesInitialized) return;
  storesInitialized = true;
  env.init();
  tabs.init();
  connections.init();
  subscriptions.init();
  panelSizes.init();
  defaultSorts.init();
};

export const createMockSelectedTopicStore = () => {
  const store = createSelectedTopicStore(1, mockEventSet as any);
  store.set({
    connectionId: 1,
    connectionEventSet: mockEventSet as any,
    selectedTopic: "factory/line/temperature",
    history: mockMqttMessages.map((message) => ({
      ...message,
      payload:
        message.id === "message-1"
          ? '{"temp":21.4,"unit":"C"}'
          : '{"humidity":42.8}',
      payloadB64: message.payload,
      payloadState: "loaded",
    })) as any,
    historySource: "memory",
    window: null,
    totalCount: mockMqttMessages.length,
    isLoadingHistory: false,
    historyRevision: 0,
    isLoadingWindow: null,
    chartHistory: null,
    isLoadingChartHistory: false,
    recordingEnabled: false,
    recordedCount: null,
    options: {
      autoSelect: true,
      compare: true,
      decoding: "none",
      format: "json",
    },
    onHistoryDelta: null,
    focusMessageId: null,
  });
  return store;
};

// Builds a synthetic history of `count` tiny messages spread evenly over
// `spanMs` milliseconds, ending at `endMs`. Mirrors the shape decode() in
// selected-topic-store.ts produces (payload + payloadB64 present).
const buildBusyHistory = (count: number, spanMs: number, endMs: number) => {
  const startMs = endMs - spanMs;
  const messages = [];
  for (let i = 0; i < count; i++) {
    const timeMs = Math.round(startMs + (spanMs * i) / (count - 1));
    const payload = `{"n":${i}}`;
    messages.push({
      id: `history-${i}`,
      topic: "factory/line/temperature",
      payload,
      payloadB64: btoa(payload),
      payloadState: "loaded",
      qos: 0,
      retain: false,
      properties: undefined,
      timeMs,
      middlewareProperties: { IsDecodedProto: false },
    });
  }
  return messages;
};

// Simulates a busy topic for perf testing/repro: seeds `historyCount`
// messages (default 5,000, matching HISTORY_WINDOW_SIZE) spread over
// `spanMinutes`, then — once `startLiveAppends()` is called — fires a batch
// of tiny live messages every `intervalMs` (default 300ms, matching the
// real drain cadence) via the same setOnHistoryDelta path the real store
// uses, so it exercises MessageTimeline exactly like production traffic.
// Kept entirely in fixtures/stories per the component-only-fix constraint.
export const createBusyMockSelectedTopicStore = (
  options: {
    historyCount?: number;
    spanMinutes?: number;
    messagesPerBatch?: number;
    intervalMs?: number;
  } = {}
) => {
  const {
    historyCount = 5000,
    spanMinutes = 40,
    messagesPerBatch = 40,
    intervalMs = 300,
  } = options;

  const store = createSelectedTopicStore(1, mockEventSet as any);
  const endMs = now;
  const history = buildBusyHistory(
    historyCount,
    spanMinutes * 60 * 1000,
    endMs
  );

  store.set({
    connectionId: 1,
    connectionEventSet: mockEventSet as any,
    selectedTopic: "factory/line/temperature",
    history: history as any,
    historySource: "memory",
    window: null,
    totalCount: history.length,
    isLoadingHistory: false,
    historyRevision: 0,
    isLoadingWindow: null,
    chartHistory: null,
    isLoadingChartHistory: false,
    recordingEnabled: false,
    recordedCount: null,
    options: {
      autoSelect: true,
      compare: true,
      decoding: "none",
      format: "json",
    },
    onHistoryDelta: null,
    focusMessageId: null,
  });

  let liveTimer: ReturnType<typeof setInterval> | null = null;
  let nextId = historyCount;

  const startLiveAppends = () => {
    if (liveTimer !== null) return;
    liveTimer = setInterval(() => {
      const batchEndMs = Date.now();
      const batch = [];
      for (let i = 0; i < messagesPerBatch; i++) {
        const id = `live-${nextId++}`;
        const payload = `{"n":${id}}`;
        batch.push({
          id,
          topic: "factory/line/temperature",
          payload,
          payloadB64: btoa(payload),
          payloadState: "loaded",
          qos: 0,
          retain: false,
          properties: undefined,
          timeMs: batchEndMs,
          middlewareProperties: { IsDecodedProto: false },
        });
      }
      const current = get({ subscribe: store.subscribe });
      store.set({
        ...current,
        history: [...current.history, ...(batch as any)],
        totalCount: current.totalCount + batch.length,
      });
      // Mirrors registerMessageListener in the real store: history is
      // updated above, then the registered onHistoryDelta callback (set by
      // MessageTimeline via setOnHistoryDelta) is invoked with the delta.
      const onHistoryDelta = get({ subscribe: store.subscribe }).onHistoryDelta;
      if (onHistoryDelta !== null) {
        onHistoryDelta({ kind: "append", messages: batch as any });
      }
    }, intervalMs);
  };

  const stopLiveAppends = () => {
    if (liveTimer !== null) {
      clearInterval(liveTimer);
      liveTimer = null;
    }
  };

  return { store, startLiveAppends, stopLiveAppends };
};

export const createMockPublishStore = (
  overrides: Record<string, unknown> = {}
) => {
  const { subscribe, set, update } = writable({
    connectionId: 1,
    topic: "factory/line/command",
    payload: '{\n  "setPoint": 22\n}',
    qos: 1,
    retain: false,
    properties: {
      payloadFormatIndicator: true,
      messageExpiryInterval: 60,
      contentType: "application/json",
      responseTopic: "factory/line/command-response",
      correlationData: "storybook",
      subscriptionIdentifier: 12,
      topicAlias: 1,
    },
    userPropertiesArray: [{ key: "source", value: "storybook" }],
    codec: "none",
    format: "json",
    forceEditorTextSetIncrement: 0,
    hasAttemptedPublish: true,
    topicError: null,
    sourceMessageId: null,
    sourceMessageName: null,
    sourceCollectionId: null,
    baseline: null,
    name: "",
    pendingCollectionId: null as number | null,
    protoOverrideChoice: "auto",
    ...overrides,
  });
  return {
    subscribe,
    set,
    setPartial: (partial: Record<string, unknown>) =>
      update((store) => ({ ...store, ...partial })),
    setName: (name: string) => update((store) => ({ ...store, name })),
    setPendingCollection: (id: number | null) =>
      update((store) => ({ ...store, pendingCollectionId: id })),
    setTopic: (topic: string) =>
      update((store) => ({
        ...store,
        topic,
        protoOverrideChoice:
          store.protoOverrideChoice === "none" ? "none" : "auto",
      })),
    getUserProperties: () => ({ source: "storybook" }),
    publish: asyncNoop,
    formatPayload: () =>
      update((store) => ({
        ...store,
        payload: JSON.stringify(JSON.parse(store.payload), null, 2),
      })),
    setSource: noop,
    markSaved: noop,
  };
};

export const mockCollectionMessage = {
  id: 1,
  collectionId: 1,
  position: 0,
  name: "Doorbell ping",
  topic: "home/doorbell/ping",
  payload: '{"ding":"dong"}',
  qos: 0,
  retain: false,
  encoding: "none",
  format: "json",
};

export const mockCollections = [
  {
    id: 1,
    position: 0,
    name: "Funzone",
    messages: [
      mockCollectionMessage,
      {
        id: 2,
        collectionId: 1,
        position: 1,
        name: "All-lights off",
        topic: "home/lights/all",
        payload: '{"state":"off"}',
        qos: 1,
        retain: true,
        encoding: "none",
        format: "json",
      },
    ],
  },
  {
    id: 2,
    connectionId: 1,
    position: 0,
    name: "Development",
    messages: [
      {
        id: 3,
        collectionId: 2,
        position: 0,
        name: "Backyard sensor",
        topic: "backyard/sensors/1",
        payload: '{"temp":45,"hello":"world"}',
        qos: 0,
        retain: false,
        encoding: "none",
        format: "json",
      },
    ],
  },
];

export const createMockChartSeriesStore = () =>
  createChartSeriesStore([
    { path: "temp", label: "temp", color: "#f5a623", visible: true },
    { path: "humidity", label: "humidity", color: "#7788fc", visible: true },
  ]);

export const mockPayloadTree = payloadTree(
  '{"temp":24.6,"humidity":61,"pressure":"1013.2","sensor":{"rssi":-72},"status":"ok"}'
);

export const createMockCollectionsStore = () => {
  const { subscribe } = writable({
    collections: mockCollections,
    isLoaded: true,
  });
  return {
    subscribe,
    load: asyncNoop,
    createCollection: async (name: string, scope: string) => ({
      id: 99,
      name,
      connectionId: scope === "connection" ? 1 : undefined,
      messages: [],
    }),
    renameCollection: asyncNoop,
    deleteCollection: asyncNoop,
    saveMessage: async () => mockCollectionMessage,
    saveMessageAt: async () => mockCollectionMessage,
    renameMessage: asyncNoop,
    moveMessage: asyncNoop,
    reorderMessages: asyncNoop,
    reorderCollections: asyncNoop,
    duplicateMessage: async () => mockCollectionMessage,
    deleteMessage: asyncNoop,
  };
};

export const createMockPublishHistoryStore = () => {
  const { subscribe, update } = writable({
    publishHistory: mockPublishHistory,
  });
  return {
    subscribe,
    savePublishEntry: asyncNoop,
    deletePublishEntry: async (id: number) =>
      update((store) => ({
        publishHistory: store.publishHistory.filter((entry) => entry.id !== id),
      })),
    setPublishDetailsFromHistoryEntry: noop,
  };
};

const propDefaults: Record<string, () => unknown> = {
  actionButtons: () => [{ icon: "copy", tooltip: "Copy", onClick: noop }],
  actionLabel: () => "Choose file",
  chartSeriesStore: () => createMockChartSeriesStore(),
  paused: () => false,
  showPoints: () => true,
  windowSeconds: () => 0,
  onToggle: () => noop,
  onAddFromPayload: () => noop,
  onPopOut: () => noop,
  onWindowSecondsChange: () => noop,
  node: () => mockPayloadTree,
  allowPress: () => true,
  ariaLabel: () => "Storybook tabs",
  bgColor: () => undefined,
  bgHoverColor: () => undefined,
  buttonClass: () => "",
  checked: () => writable(true),
  checkedBool: () => true,
  close: () => noop,
  closeOnPointerDown: () => true,
  codec: () => "none",
  collapsed: () => false,
  collapseSidebar: () => noop,
  collection: () => mockCollections[0],
  collectionsStore: () => createMockCollectionsStore(),
  config: () => ({ contextChars: 30, maxDisplayChars: 80 }),
  currentCollectionId: () => 1,
  entry: () => mockPublishHistory[0],
  expand: () => noop,
  initialValue: () => "Storybook name",
  isTopic: () => false,
  onBack: () => noop,
  onCommit: () => noop,
  onCreate: () => asyncNoop,
  onNewMessage: () => noop,
  onOpenEntry: () => noop,
  onOpenMessage: () => noop,
  onSearch: () => noop,
  onSelect: () => noop,
  onSetDockMode: () => noop,
  openChartWindow: () => noop,
  scope: () => "global",
  connection: () => mockConnection,
  connectionId: () => 1,
  connectionIsValid: () => true,
  connections: () => mockConnections,
  data: () => ({
    contentType: "application/json",
    payloadFormatIndicator: true,
    messageExpiryInterval: 60,
    topicAlias: 1,
    responseTopic: "factory/line/command-response",
    correlationData: "storybook",
    subscriptionIdentifier: 12,
  }),
  defaultChecked: () => true,
  defaultTab: () => 0,
  defaultValue: () => "mqtt",
  defaultValueText: () => "mqtt",
  disabled: () => false,
  dockMode: () => "right",
  errorMessage: () => "Field is required",
  expandedTopicsStore: () => {
    const store = createExpandedTopicsStore();
    store.expandMultipleTopics(["factory", "factory/line"]);
    return store;
  },
  exportTopicMessages: () => asyncNoop,
  copyTopicPath: () => noop,
  copyPayload: () => noop,
  getTopicPayload: () => () => null,
  onClearRetained: () => noop,
  onClearRetainedBelow: () => noop,
  feedbackText: () => "Copied",
  firstConnectedAtMs: () => now - 600000,
  forceOpen: () => true,
  format: () => "json",
  formatPayload: () => noop,
  getAllTopics: () => () => [
    "factory",
    "factory/line",
    "factory/line/temperature",
  ],
  getMatchingSubscription: () => async () => mockSubscriptions[0],
  getOptionDisplay: () => (option?: unknown) => String(option ?? "None"),
  getOptionLabel: () => (option?: unknown) => String(option ?? "None"),
  getTopicMatchesSubscription: () => async () => mockSubscriptions[0],
  hasError: () => false,
  headers: () => mockHeaders,
  headersToCompare: () => ({ ...mockHeaders, contentType: "text/plain" }),
  height: () => 20,
  highlightedTopicStore: () => createHighlightedMqttTopicsStore(),
  icon: () => "settings",
  iconClass: () => "text-primary",
  iconPlacement: () => "left",
  iconSize: () => 18,
  iconType: () => "settings",
  id: () => "storybook-panel",
  inputClass: () => "",
  inputEl: () => undefined,
  isActive: () => true,
  isAutoSelectingMostRecent: () => true,
  isComparing: () => true,
  isDecodedProto: () => false,
  isProtoDecodeFailed: () => false,
  protoDescriptorName: () => undefined,
  isExpanded: () => true,
  isOpen: () => writable(true),
  isPublishDisabled: () => false,
  isReadyOnly: () => false,
  isSelected: () => true,
  label: () => "Enable option",
  left: () => '{"before": true}',
  maxContainerWidth: () => 720,
  maxSize: () => 520,
  message: () => '{"temp":21.4,"unit":"C"}',
  messageCount: () => 12,
  minSize: () => 180,
  mqttData: () => mockMqttData,
  pinnedTopics: () => [
    "factory/line/temperature",
    "factory/line/humidity",
    "warehouse/dock2/door",
  ],
  pinnedTopicsStore: () => createStaticPinnedTopicsStore(),
  // In memory only (null connection), so stories never read or write the
  // real app's saved expansion.
  pinnedExpansionStore: () => createPinnedExpansionStore(null),
  isPinned: () => false,
  onTogglePin: () => noop,
  onUnpin: () => noop,
  onUnpinAll: () => noop,
  mqttVersion: () => "5",
  name: () => "storybook-field",
  newTabButtonWidth: () => 126,
  noTitleMargin: () => false,
  onBlur: () => noop,
  onCancel: () => noop,
  onChange: () => noop,
  onClick: () => noop,
  onConfirm: () => noop,
  onCrossClick: () => noop,
  onDeleteClick: () => noop,
  onFileChosen: () => noop,
  onFileRemoved: () => noop,
  onFocus: () => noop,
  onMessageSelect: () => noop,
  onTopicSelect: () => noop,
  open: () => writable(true),
  openDelay: () => 120,
  options: () => ["mqtt", "mqtts", "ws", "wss"],
  payload: () => '{"temp":21.4,"unit":"C"}',
  payloadLeftForCompare: () => '{"temp":20.9,"unit":"C"}',
  placement: () => "bottom",
  placeholder: () => "Select an option",
  preventFocus: () => false,
  publishHistoryStore: () => createMockPublishHistoryStore(),
  publishStore: () => createMockPublishStore(),
  readOnly: () => false,
  resizeEdge: () => "right",
  retain: () => false,
  right: () => '{"after": true}',
  rowName: () => "Content Type",
  rowValue: () => "application/json",
  rowValueDiff: () => "+",
  rowValueToCompare: () => "text/plain",
  rowValueToCompareDiff: () => "-",
  sameWidth: () => false,
  searchStore: () => createSearchStore(),
  searchString: () => "factory",
  selectAll: () => false,
  searchTerm: () => "line",
  searchText: () => "line",
  selected: () => writable({ label: "MQTT", value: "mqtt" }),
  selectedArrivedAtMs: () => now - 60000,
  selectedRetain: () => false,
  selectedTopic: () => "factory/line/temperature",
  selectedTopicStore: () => createMockSelectedTopicStore(),
  setEditorText: () => noop,
  setValue: () => noop,
  showCloseButton: () => true,
  size: () => "medium",
  sortDir: () => "desc",
  sortKey: () => "topic",
  sortStore: () => createSortStore({ key: "topic", dir: "desc" }),
  startEmpty: () => false,
  state: () => "connected",
  subtopicCount: () => 2,
  syntaxHighlight: () => true,
  tabs: () => [
    { title: "Payload" },
    { title: "Headers" },
    { title: "User Properties" },
  ],
  text: () => "Storybook content",
  textToCopy: () => '{"temp":21.4}',
  textToCopyOnLeft: () => '{"temp":20.9}',
  timestamp: () => new Date(now - 90000).toISOString(),
  title: () => "Storybook item",
  toggleExpansion: () => noop,
  tooltipOpenDelay: () => 120,
  tooltipPlacement: () => "bottom",
  tooltipText: () => "Copy value",
  topic: () => "factory/line/temperature",
  topicLevel: () => "temperature",
  triggerClass: () => "",
  triggerIconSize: () => 16,
  triggerText: () => "Actions",
  triggerVariant: () => "secondary",
  type: () => "settings",
  userProperties: () => [{ key: "source", value: "storybook" }],
  userPropertiesToCompare: () => ({ source: "previous", priority: "low" }),
  value: () => "Storybook value",
  valueDiff: () => "+",
  valueLabel: () => "Selected path",
  variant: () => "secondary",
  width: () => 360,
};

const componentDefaults: Record<string, Record<string, unknown>> = {
  FieldPicker: {
    node: mockPayloadTree,
    selected: new Map([
      ["temp", "#f5a623"],
      ["humidity", "#7788fc"],
    ]),
    onToggle: noop,
  },
  TopicChart: { style: "line" },
  ChartView: { topic: "factory/line/temperature" },
  ChartOptions: { style: "line" },
  BaseNumberInput: { value: 42, label: "Port", name: "port" },
  BigAddConnectionButton: { onClick: noop },
  Button: { variant: "secondary", iconType: "plus", iconPlacement: "left" },
  CodeEditor: { text: '{\n  "temp": 21.4\n}', format: "json" },
  ConnectionStatusCircle: { state: "connected" },
  DiffCodeEditor: { format: "json" },
  FeedbackDialog: { open: writable(true) },
  FilePathPicker: {
    variant: "certificate",
    actionLabel: "Choose certificate",
    valueLabel: "Certificate",
    value: "/Users/sam/certs/client.pem",
  },
  GiveFeedbackCard: {
    icon: "feature",
    iconClass: "text-success",
    title: "I have an idea",
    text: "Suggest a feature or workflow improvement.",
  },
  Icon: { type: "settings", size: 24 },
  IconButton: { tooltipText: "Settings" },
  PublishPanel: { isOpen: true, open: noop, close: noop },
  ConfirmDeleteDialog: {
    isOpen: writable(true),
    title: "Delete collection",
    description: 'Delete "Funzone"? The 2 messages in it will also be deleted.',
  },
  InlineNameInput: { name: "inline-name" },
  // Menus render closed; the global `open` default is for dialogs.
  AddToCollectionMenu: {
    placeholder: "Type to add new collection",
    open: writable(false),
  },
  DropdownMenu: { open: writable(false) },
  PublishView: { isPublishDisabled: false },
  SavedMessageRow: { message: mockCollectionMessage },
  SearchMessagesModal: { isOpen: writable(true) },
  Sidebar: { isOpen: true, open: noop, close: noop },
  Sparkline: { points: mockSparklinePoints, height: 28 },
  SparkplugPanel: {
    treeState: mockSparkplugTreeState,
    width: 680,
    filter: "",
    decodingState: "on",
    connectionState: "connected",
    enablingDecoding: false,
    onEnableDecoding: noop,
    onRequestRebirth: noop,
    onCopyMetricList: noop,
    onSelectMetric: noop,
    onCopyValue: noop,
    onClearWarnings: noop,
    onClearFilter: noop,
  },
  SparkplugRow: {
    row: mockSparkplugNodeRow,
    nowMs: now,
    domId: "sparkplug-row-story",
    isSelected: false,
    isActive: false,
    treeFocused: false,
    isHighlighted: false,
    compact: false,
    connected: true,
    onActivate: noop,
    onRequestRebirth: noop,
    onCopyMetricList: noop,
    onCopyValue: noop,
  },
  StatTile: {
    label: "Msg/s in",
    value: "1.2k",
    unit: "/s",
    points: mockSparklinePoints,
    exact: "1,204",
    windowName: "15m",
  },
  Select: {
    options: ["mqtt", "mqtts", "ws", "wss"],
    defaultValue: "mqtt",
    getOptionLabel: (option: unknown) => String(option).toUpperCase(),
  },
  Switch: { name: "tls", label: "TLS enabled" },
  MemoryFormula: {
    budgetMb: 512,
    // Mirrors memoryLimitModel in backend/app/memlimit.go and the Storybook
    // mock of GetMemoryLimitModel: 1 GiB base plus 3/2 of the budget per
    // connected connection.
    limitModel: {
      baseBytes: 1024 * 1024 * 1024,
      budgetFactorNumerator: 3,
      budgetFactorDenominator: 2,
    },
  },
};

export const getStoryArgs = (
  _storyId: string,
  componentName: string,
  props: string[]
) => {
  const args: Record<string, unknown> = {};
  for (const prop of props) {
    const factory = propDefaults[prop];
    if (factory) args[prop] = factory();
  }
  return { ...args, ...(componentDefaults[componentName] ?? {}) };
};

export const getStoryArgTypes = (_componentName: string, props: string[]) => {
  const enumOptions: Record<string, string[]> = {
    as: ["button", "a", "div"],
    codec: ["none", "base64", "hex"],
    dockMode: ["right", "bottom", "window"],
    format: ["none", "json", "json-prettier", "xml"],
    iconPlacement: ["left", "right"],
    kind: ["number", "text"],
    mqttVersion: ["3", "5"],
    placement: ["top", "right", "bottom", "left"],
    resizeEdge: ["left", "right", "top"],
    size: ["small", "medium"],
    sortDir: ["asc", "desc"],
    sortKey: ["time", "topic", "rate", "msgs"],
    state: ["connected", "disconnected", "connecting", "reconnecting"],
    triggerVariant: ["primary", "secondary", "text"],
    variant: ["primary", "secondary", "text"],
  };
  return Object.fromEntries(
    props
      .filter((prop) => enumOptions[prop])
      .map((prop) => [prop, { control: "select", options: enumOptions[prop] }])
  );
};

export const getStoryChildren = (componentName: string) => {
  if (componentName === "Button") return "Run query";
  if (componentName === "AddFieldButton") return "Add field";
  if (componentName === "Card") return "Card content";
  if (componentName === "DialogActionBar") return "Dialog actions";
  if (componentName === "DropdownMenuItem") return "Menu item";
  if (componentName === "PanelHeader") return "Panel header";
  if (componentName === "PageHeaderBar") return "Page header";
  if (componentName === "Tooltip") return "Hover target";
  return "Storybook preview";
};
