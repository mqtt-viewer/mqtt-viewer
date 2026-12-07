// Storybook mock for bindings/mqtt-viewer/backend/app/app.

import {
  mockConnection,
  mockConnectionDetails,
  mockDisconnectedConnection,
  mockEventSet,
  mockHeaders,
  mockLoadedProtoFiles,
  mockMqttMessages,
  mockPublishHistory,
  mockSubscriptions,
} from "@/stories/fixtures";
import * as app from "./models";
import * as models from "../models/models";
import * as update from "../update/models";
import * as topicmatching from "../topic-matching/models";

const appConnection = (connection: typeof mockConnection) => ({
  connectionDetails: connection.connectionDetails,
  isConnected: connection.isConnected,
  eventSet: connection.eventSet,
});

// Proto import state: mutable per-connection mock data so choosing a folder,
// uploading files, re-importing and removing are all interactive in
// Storybook. Matches ChooseDirectory's mock return value; any other chosen
// dir "fails to compile" as folder-not-found.
const MOCK_PROTO_SUCCESS_DIR = "/Users/sam/certs";

// Not read from mockConnectionDetails.protoRegDir directly: fixtures.ts
// pulls in stores/connections.ts, which imports this module (aliased in
// place of the real bindings), so referencing another fixtures.ts export at
// module-eval time here is a circular-import footgun. Kept in sync with
// mockConnectionDetails.protoRegDir by hand instead.
//
// loadError lets a story simulate a connection whose internal import exists
// but fails to compile (e.g. a broken .proto edited in place since the last
// successful import).
let mockProtoImportByConnectionId: Record<
  number,
  { imported: boolean; sourceDir: string; loadError?: string }
> = {
  1: { imported: true, sourceDir: "/Users/sam/certs" },
  // Connection id 102: ProtoSection's "Compile error" story.
  102: {
    imported: true,
    sourceDir: "/Users/sam/broken-protos",
    loadError: 'broken.proto:12:3: syntax error: unexpected "}"',
  },
  // Connection id 103: ProtoSection's "Import failed, kept previous" story.
  103: { imported: true, sourceDir: "/Users/sam/certs" },
  // Connection id 106: ProtoSection's "Imported from upload" story (no
  // source folder, so no Re-import).
  106: { imported: true, sourceDir: "" },
};

// Mirrors the backend's import contract: files that don't compile reject
// with the compile error (paths relative to the import) and leave any
// previous import untouched. A story triggers it by uploading a file whose
// content contains MOCK_PROTO_BROKEN_MARKER.
const MOCK_PROTO_BROKEN_MARKER = "BROKEN";
const MOCK_PROTO_COMPILE_ERROR =
  "telemetry.proto:4:8: open common/units.proto: no such file or directory";

let mockProtoRulesByConnectionId: Record<number, models.ProtoBindingRule[]> = {
  1: [
    new models.ProtoBindingRule({
      id: 1,
      connectionId: 1,
      topicFilter: "sensors/+/telemetry",
      messageType: "mqtt.viewer.DeviceState",
      sortOrder: 0,
    }),
  ],
};

const buildMockProtoStateResult = (connectionId: number): app.ProtoStateResult => {
  const rules = mockProtoRulesByConnectionId[connectionId] ?? [];
  const importState = mockProtoImportByConnectionId[connectionId];
  if (!importState?.imported) {
    return new app.ProtoStateResult({
      dir: "",
      loadError: "",
      sourceDir: "",
      hasImport: false,
      rules,
    });
  }
  if (importState.loadError) {
    return new app.ProtoStateResult({
      dir: `/mock/proto-imports/${connectionId}`,
      loadError: importState.loadError,
      sourceDir: importState.sourceDir,
      hasImport: true,
      rules,
    });
  }
  const descriptorNames = Object.values(mockLoadedProtoFiles).flat().sort();
  return new app.ProtoStateResult({
    dir: `/mock/proto-imports/${connectionId}`,
    loadError: "",
    sourceDir: importState.sourceDir,
    hasImport: true,
    fileDescriptors: mockLoadedProtoFiles,
    descriptorNames,
    rules,
  });
};

export async function GetProtoBindingRulesByConnectionId(
  connectionId: number
): Promise<models.ProtoBindingRule[]> {
  return mockProtoRulesByConnectionId[connectionId] ?? [];
}

export async function AddProtoBindingRule(
  connectionId: number,
  rule: models.ProtoBindingRule
): Promise<models.ProtoBindingRule> {
  const existing = mockProtoRulesByConnectionId[connectionId] ?? [];
  const sortOrder = existing.reduce((max, r) => Math.max(max, r.sortOrder + 1), 0);
  const created = new models.ProtoBindingRule({
    ...rule,
    id: Date.now(),
    connectionId,
    sortOrder,
  });
  mockProtoRulesByConnectionId[connectionId] = [...existing, created];
  return created;
}

export async function UpdateProtoBindingRule(
  connectionId: number,
  rule: models.ProtoBindingRule
): Promise<models.ProtoBindingRule> {
  const existing = mockProtoRulesByConnectionId[connectionId] ?? [];
  mockProtoRulesByConnectionId[connectionId] = existing.map((r) =>
    r.id === rule.id ? new models.ProtoBindingRule({ ...r, ...rule }) : r
  );
  return rule;
}

export async function DeleteProtoBindingRule(
  connectionId: number,
  id: number
): Promise<void> {
  const existing = mockProtoRulesByConnectionId[connectionId] ?? [];
  mockProtoRulesByConnectionId[connectionId] = existing.filter((r) => r.id !== id);
}

export async function ReorderProtoBindingRules(
  connectionId: number,
  orderedIds: number[]
): Promise<void> {
  const existing = mockProtoRulesByConnectionId[connectionId] ?? [];
  const byId = new Map(existing.map((r) => [r.id, r]));
  mockProtoRulesByConnectionId[connectionId] = orderedIds
    .map((id, index) => {
      const rule = byId.get(id);
      return rule ? new models.ProtoBindingRule({ ...rule, sortOrder: index }) : undefined;
    })
    .filter((r): r is models.ProtoBindingRule => !!r);
}

export async function LoadProtoRegistry(
  connectionId: number
): Promise<app.ProtoStateResult> {
  return buildMockProtoStateResult(connectionId);
}

export async function ImportProtoDir(
  connectionId: number,
  sourceDir: string
): Promise<app.ProtoStateResult> {
  if (sourceDir !== MOCK_PROTO_SUCCESS_DIR) {
    throw new Error("folder not found");
  }
  mockProtoImportByConnectionId[connectionId] = { imported: true, sourceDir };
  return buildMockProtoStateResult(connectionId);
}

export async function ImportProtoFiles(
  connectionId: number,
  files: app.ProtoUploadFile[]
): Promise<app.ProtoStateResult> {
  if (!files || files.length === 0) {
    throw new Error("no files to import");
  }
  // Mirrors the backend's validateProtoUploadName so a story can exercise
  // the rejected-upload path (e.g. an "action error" line) the same way a
  // real non-.proto upload would.
  const badName = files.find((f) => !f.name.endsWith(".proto"));
  if (badName) {
    throw new Error(`invalid file name: "${badName.name}" (must end in .proto)`);
  }
  if (files.some((f) => f.content.includes(MOCK_PROTO_BROKEN_MARKER))) {
    throw new Error(MOCK_PROTO_COMPILE_ERROR);
  }
  mockProtoImportByConnectionId[connectionId] = { imported: true, sourceDir: "" };
  return buildMockProtoStateResult(connectionId);
}

export async function ReimportProto(
  connectionId: number
): Promise<app.ProtoStateResult> {
  const importState = mockProtoImportByConnectionId[connectionId];
  if (!importState?.sourceDir) {
    throw new Error("no source folder recorded");
  }
  return buildMockProtoStateResult(connectionId);
}

export async function ClearProtoImport(
  connectionId: number
): Promise<app.ProtoStateResult> {
  mockProtoImportByConnectionId[connectionId] = { imported: false, sourceDir: "" };
  return buildMockProtoStateResult(connectionId);
}

export async function GetProtoState(
  connectionId: number
): Promise<app.ProtoStateResult> {
  return buildMockProtoStateResult(connectionId);
}

export async function GetMatchingProtoTypeForTopic(
  connectionId: number,
  topic: string
): Promise<topicmatching.ProtoBindingMatch> {
  const rules = mockProtoRulesByConnectionId[connectionId] ?? [];
  const rule = rules.find((r) => r.topicFilter === topic);
  if (rule) {
    return new topicmatching.ProtoBindingMatch({
      messageType: rule.messageType,
      filter: rule.topicFilter,
      source: "rule",
    });
  }
  if (topic.startsWith("spBv1.0/")) {
    return new topicmatching.ProtoBindingMatch({
      messageType: "SparkplugBPayload",
      filter: "spBv1.0/#",
      source: "sparkplug",
    });
  }
  return new topicmatching.ProtoBindingMatch();
}

export async function AddSubscription(
  connectionId: number
): Promise<models.Subscription | null> {
  return new models.Subscription({
    id: Date.now(),
    connectionId,
    topic: "storybook/new/topic",
    qos: 0,
  });
}

export async function CheckForUpdates(): Promise<update.UpdateResponse | null> {
  return null;
}

export async function ChooseCertFile(_currentPath: string): Promise<string> {
  return "/Users/sam/certs/storybook-client.pem";
}

export async function ChooseDirectory(_currentPath: string): Promise<string> {
  return "/Users/sam/certs";
}

export async function ClearConnectionHistory(
  _connectionId: number
): Promise<void> {}

// Client-logs mocks. LogEntry is a flat {timestampMs, level, message} shape;
// plain objects satisfy it structurally in stories.
export async function GetConnectionLogs(_connId: number): Promise<any[]> {
  const base = 1_710_000_000_000;
  return [
    {
      timestampMs: base,
      level: "info",
      message: "connection state changed from disconnected to connecting",
    },
    {
      timestampMs: base + 500,
      level: "info",
      message: "connection state changed from connecting to connected",
    },
    { timestampMs: base + 1200, level: "debug", message: "PINGREQ sent" },
    { timestampMs: base + 1400, level: "debug", message: "PINGRESP received" },
    {
      timestampMs: base + 2600,
      level: "warn",
      message: "reconnecting to broker",
    },
    {
      timestampMs: base + 3000,
      level: "error",
      message: "connect failed: connection refused",
    },
  ];
}

export async function ClearConnectionLogs(_connId: number): Promise<void> {}

export async function SetConnectionDebugLogging(
  _connId: number,
  _enabled: boolean
): Promise<void> {}

export async function SetLogsStreaming(
  _connId: number,
  _streaming: boolean
): Promise<void> {}

// App settings / message retention mocks.
let mockAppSettings = new models.AppSettings({
  id: 1,
  memoryBudgetBytes: 512 * 1024 * 1024,
  recordingEnabled: false,
  diskBudgetBytes: 1 * 1024 * 1024 * 1024,
  hasSeenHistoryPrompt: false,
  lastSeenChangelogVersion: "",
  launchCount: 0,
  hasSeenStarPrompt: false,
  topicPanelDockMode: "right",
  topicPanelLastDockedSide: "right",
  ignoredUpdateVersion: "",
});
let mockDatabaseSizeBytes = 250 * 1024 * 1024;

export async function GetAppSettings(): Promise<models.AppSettings> {
  return mockAppSettings;
}

export async function UpdateAppSettings(params: {
  memoryBudgetBytes: number;
  recordingEnabled: boolean;
  diskBudgetBytes: number;
  hasSeenHistoryPrompt: boolean;
}): Promise<models.AppSettings> {
  mockAppSettings = new models.AppSettings({ id: 1, ...params });
  return mockAppSettings;
}

export async function AcknowledgeChangelog(
  version: string
): Promise<models.AppSettings> {
  mockAppSettings = new models.AppSettings({
    ...mockAppSettings,
    lastSeenChangelogVersion: version,
  });
  return mockAppSettings;
}

export async function AcknowledgeStarPrompt(): Promise<models.AppSettings> {
  mockAppSettings = new models.AppSettings({
    ...mockAppSettings,
    hasSeenStarPrompt: true,
  });
  return mockAppSettings;
}

export async function SetTopicPanelDock(
  mode: string,
  lastDockedSide: string
): Promise<models.AppSettings> {
  mockAppSettings = new models.AppSettings({
    ...mockAppSettings,
    topicPanelDockMode: mode,
    topicPanelLastDockedSide: lastDockedSide,
  });
  return mockAppSettings;
}

export async function SkipUpdateVersion(
  version: string
): Promise<models.AppSettings> {
  mockAppSettings = new models.AppSettings({
    ...mockAppSettings,
    ignoredUpdateVersion: version,
  });
  return mockAppSettings;
}

export async function OpenTopicWindow(_params: {
  connectionId: number;
}): Promise<void> {}

export async function FocusTopicWindow(_params: {
  connectionId: number;
}): Promise<void> {}

export async function GetDatabaseSizeBytes(): Promise<number> {
  return mockDatabaseSizeBytes;
}

export async function ClearReceivedMessages(
  _connectionId: number
): Promise<void> {
  mockDatabaseSizeBytes = 0;
}
export async function ConnectMqtt(_connectionId: number): Promise<void> {}
export async function DeleteConnection(_connectionId: number): Promise<void> {}
export async function DeleteFilterHistoryEntry(
  _connectionId: number,
  _text: string
): Promise<void> {}
export async function DeletePublishHistoryEntry(_id: number): Promise<void> {}
export async function DeleteRetainedMessage(
  _connectionId: number,
  _topic: string
): Promise<void> {}
export async function DeleteRetainedMessages(
  _connectionId: number,
  _topics: string[]
): Promise<void> {}
export async function DeleteSubscription(
  _connectionId: number,
  _subscriptionId: number
): Promise<void> {}
export async function DisconnectMqtt(_connectionId: number): Promise<void> {}

export async function ExportAllMessages(
  _connectionId: number
): Promise<string> {
  return "/Users/sam/exports/mqtt-messages-all.json";
}
export async function ExportTopicMessages(
  _connectionId: number,
  topic: string
): Promise<string> {
  return `/Users/sam/exports/mqtt-messages-${topic.replaceAll("/", "-")}.json`;
}

export async function ExportAllMessagesData(
  _connectionId: number
): Promise<app.ExportedMessagesPayload> {
  return new app.ExportedMessagesPayload({
    filename: "mqtt-messages-all.json",
    json: "[]",
  });
}
export async function ExportTopicMessagesData(
  _connectionId: number,
  topic: string
): Promise<app.ExportedMessagesPayload> {
  return new app.ExportedMessagesPayload({
    filename: `mqtt-messages-${topic.replaceAll("/", "-")}.json`,
    json: "[]",
  });
}

export async function GetAllConnections(): Promise<app.Connections> {
  return new app.Connections({
    connections: {
      1: appConnection(mockConnection),
      2: appConnection(mockDisconnectedConnection),
    },
  });
}

export async function GetAllSubscriptionsByConnectionId(): Promise<{
  [key: number]: models.Subscription[];
}> {
  return {
    1: mockSubscriptions.map(
      (subscription) => new models.Subscription(subscription)
    ),
  };
}

// In-memory collections so storybook interactions behave like the app
let nextCollectionId = 100;
let nextCollectionMessageId = 100;
const mockCollectionsState: models.Collection[] = [
  new models.Collection({
    id: 1,
    name: "Funzone",
    messages: [
      {
        id: 1,
        collectionId: 1,
        name: "Doorbell ping",
        topic: "home/doorbell/ping",
        payload: '{"ding":"dong"}',
        qos: 0,
        retain: false,
        encoding: "none",
        format: "json",
      },
      {
        id: 2,
        collectionId: 1,
        name: "All-lights off",
        topic: "home/lights/all",
        payload: '{"state":"off"}',
        qos: 1,
        retain: true,
        encoding: "none",
        format: "json",
      },
    ],
  }),
  new models.Collection({
    id: 2,
    connectionId: 1,
    name: "Development",
    messages: [
      {
        id: 3,
        collectionId: 2,
        name: "Backyard sensor",
        topic: "backyard/sensors/1",
        payload: '{"temp":45,"hello":"world"}',
        qos: 0,
        retain: false,
        encoding: "none",
        format: "json",
      },
    ],
  }),
];

const findMockCollectionMessage = (id: number) => {
  for (const collection of mockCollectionsState) {
    const message = collection.messages.find((m) => m.id === id);
    if (message) return { collection, message };
  }
  return null;
};

export async function GetCollectionCollapsedStates(): Promise<
  models.CollectionCollapsedState[]
> {
  return [];
}

export async function SetCollectionCollapsed(
  _collectionId: number,
  _collapsed: boolean
): Promise<void> {}

export async function GetCollectionsForConnection(
  _connectionId: number
): Promise<models.Collection[]> {
  return mockCollectionsState;
}

export async function CreateCollection(
  params: app.CreateCollectionParams
): Promise<models.Collection> {
  const collection = new models.Collection({
    id: nextCollectionId++,
    name: params.name,
    connectionId: params.connectionId,
    messages: [],
  });
  mockCollectionsState.push(collection);
  return collection;
}

export async function RenameCollection(
  id: number,
  name: string
): Promise<models.Collection> {
  const collection = mockCollectionsState.find((c) => c.id === id);
  if (collection) collection.name = name;
  return collection ?? new models.Collection({ id, name });
}

export async function DeleteCollection(id: number): Promise<void> {
  const index = mockCollectionsState.findIndex((c) => c.id === id);
  if (index >= 0) mockCollectionsState.splice(index, 1);
}

export async function GetConnectionGroups(): Promise<
  models.ConnectionGroup[]
> {
  return [];
}

export async function NewConnectionGroup(
  name: string
): Promise<models.ConnectionGroup> {
  return new models.ConnectionGroup({ id: 1, name });
}

export async function RenameConnectionGroup(
  id: number,
  name: string
): Promise<models.ConnectionGroup> {
  return new models.ConnectionGroup({ id, name });
}

export async function SetConnectionGroupCollapsed(
  _id: number,
  _collapsed: boolean
): Promise<void> {}

export async function DeleteConnectionGroup(_id: number): Promise<void> {}

export async function SetConnectionGroup(
  _connectionId: number,
  _groupId: number | null
): Promise<void> {}

export async function SaveCollectionMessage(
  params: app.SaveCollectionMessageParams
): Promise<models.CollectionMessage> {
  if (params.id) {
    const found = findMockCollectionMessage(params.id);
    if (found) {
      Object.assign(found.message, params);
      return found.message;
    }
  }
  const message = new models.CollectionMessage({
    ...params,
    id: nextCollectionMessageId++,
  });
  const collection = mockCollectionsState.find(
    (c) => c.id === params.collectionId
  );
  collection?.messages.push(message);
  return message;
}

export async function RenameCollectionMessage(
  id: number,
  name: string
): Promise<models.CollectionMessage> {
  const found = findMockCollectionMessage(id);
  if (found) found.message.name = name;
  return found?.message ?? new models.CollectionMessage({ id, name });
}

export async function MoveCollectionMessage(
  id: number,
  targetCollectionId: number
): Promise<models.CollectionMessage> {
  const found = findMockCollectionMessage(id);
  if (!found) return new models.CollectionMessage({ id });
  found.collection.messages = found.collection.messages.filter(
    (m) => m.id !== id
  );
  found.message.collectionId = targetCollectionId;
  const target = mockCollectionsState.find((c) => c.id === targetCollectionId);
  target?.messages.push(found.message);
  return found.message;
}

export async function DuplicateCollectionMessage(
  id: number
): Promise<models.CollectionMessage> {
  const found = findMockCollectionMessage(id);
  if (!found) return new models.CollectionMessage({ id });
  const copy = new models.CollectionMessage({
    ...found.message,
    id: nextCollectionMessageId++,
    name: `${found.message.name} copy`,
  });
  found.collection.messages.push(copy);
  return copy;
}

export async function ReorderCollectionMessages(
  collectionId: number,
  orderedIds: number[]
): Promise<models.CollectionMessage[]> {
  const target = mockCollectionsState.find((c) => c.id === collectionId);
  if (!target) return [];
  const moved: models.CollectionMessage[] = [];
  for (const id of orderedIds) {
    const found = findMockCollectionMessage(id);
    if (!found) continue;
    found.collection.messages = found.collection.messages.filter(
      (m) => m.id !== id
    );
    found.message.collectionId = collectionId;
    found.message.position = moved.length;
    moved.push(found.message);
  }
  target.messages = moved;
  return moved;
}

export async function ReorderCollections(
  _connectionId: number | null,
  orderedIds: number[]
): Promise<void> {
  orderedIds.forEach((id, index) => {
    const collection = mockCollectionsState.find((c) => c.id === id);
    if (collection) collection.position = index;
  });
}

export async function DeleteCollectionMessage(id: number): Promise<void> {
  const found = findMockCollectionMessage(id);
  if (found) {
    found.collection.messages = found.collection.messages.filter(
      (m) => m.id !== id
    );
  }
}

// In-memory sys metric mappings so the broker-status editor behaves in
// storybook like the app.
let nextSysMetricMappingId = 100;
const mockSysMetricMappings: models.SysMetricMapping[] = [];

export async function GetSysMetricMappingsByConnectionId(
  connId: number
): Promise<models.SysMetricMapping[]> {
  return mockSysMetricMappings
    .filter((m) => m.connectionId === connId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

export async function AddSysMetricMapping(
  connId: number,
  mapping: models.SysMetricMapping
): Promise<models.SysMetricMapping | null> {
  const added = new models.SysMetricMapping({
    ...mapping,
    id: nextSysMetricMappingId++,
    connectionId: connId,
  });
  mockSysMetricMappings.push(added);
  return added;
}

export async function UpdateSysMetricMapping(
  _connId: number,
  mapping: models.SysMetricMapping
): Promise<models.SysMetricMapping | null> {
  const index = mockSysMetricMappings.findIndex((m) => m.id === mapping.id);
  if (index >= 0) mockSysMetricMappings[index] = mapping;
  return mapping;
}

export async function DeleteSysMetricMapping(
  _connId: number,
  id: number
): Promise<void> {
  const index = mockSysMetricMappings.findIndex((m) => m.id === id);
  if (index >= 0) mockSysMetricMappings.splice(index, 1);
}

export async function GetSysMessageHistory(
  _connectionId: number
): Promise<any[]> {
  return [];
}

export async function GetSparkplugMessageHistory(
  _connectionId: number
): Promise<{ messages: any[]; suspendedOrd: number }> {
  return { messages: [], suspendedOrd: 0 };
}

export async function GetSparkplugSuspendedOrd(
  _connectionId: number
): Promise<number> {
  return 0;
}

export async function PublishSparkplugRebirth(
  _connectionId: number,
  _group: string,
  _edgeNode: string
): Promise<void> {}

export async function GetRetainedTopicsUnderPrefix(
  _connId: number,
  _prefix: string
): Promise<string[]> {
  return [];
}

export async function OpenBrokerStatusWindow(
  _connectionId: number
): Promise<void> {}

export async function OpenChartWindow(_params: {
  connectionId: number;
  topic: string;
  fields: string[];
}): Promise<void> {}

export async function GetEnvInfo(): Promise<app.EnvInfo> {
  return new app.EnvInfo({
    isDev: true,
    serverAddress: "localhost",
    version: "storybook",
    isServerMode: false,
  });
}

export async function GetFilterHistoriesForConnection(
  connectionId: number
): Promise<models.FilterHistory[]> {
  return [
    new models.FilterHistory({
      id: 1,
      connectionId,
      text: "factory/line",
      lastUsed: new Date().toISOString(),
    }),
  ];
}

export async function GetMatchingSubscriptionForTopic(
  connectionId: number,
  topic: string
): Promise<models.Subscription | null> {
  return new models.Subscription({
    ...mockSubscriptions[0],
    connectionId,
    topic,
  });
}

export async function GetMessageHistory(
  _connectionId: number,
  _topic: string,
  _limit?: number
): Promise<any[]> {
  return mockMqttMessages;
}

export async function GetReceivedMessageWindow(
  _connectionId: number,
  _topic: string,
  _beforeID: number,
  _afterID: number,
  _limit: number
): Promise<any[]> {
  return mockMqttMessages;
}

export async function GetReceivedMessageCount(
  _connectionId: number,
  _topic: string
): Promise<number> {
  return mockMqttMessages.length;
}

// Lightweight stubs (id/timeMs/qos/retain, no payload) mirroring the real
// GetMessageTimeline/GetReceivedTimelineWindow bindings used by the
// selection timeline. Computed lazily (not a module-level const) to avoid
// depending on fixtures.ts's own initialization order.
const mockMqttMessageStubs = () =>
  mockMqttMessages.map((m) => ({
    id: m.id,
    timeMs: m.timeMs,
    qos: m.qos,
    retain: m.retain,
  }));

export async function GetMessageTimeline(
  _connectionId: number,
  _topic: string,
  _limit: number
): Promise<any[]> {
  return mockMqttMessageStubs();
}

export async function GetReceivedTimelineWindow(
  _connectionId: number,
  _topic: string,
  _beforeID: number,
  _afterID: number,
  _limit: number
): Promise<any[]> {
  return mockMqttMessageStubs();
}

export async function GetMessageById(
  _connectionId: number,
  topic: string,
  id: string,
  _timeMs: number
): Promise<[any, boolean]> {
  const found = mockMqttMessages.find((m) => m.id === id);
  if (!found) return [{}, false];
  return [{ ...found, topic }, true];
}

export async function GetReceivedMessageById(
  _connectionId: number,
  topic: string,
  id: number
): Promise<[any, boolean]> {
  const found = mockMqttMessages.find((m) => m.id === String(id));
  if (!found) return [{}, false];
  return [{ ...found, topic }, true];
}

export async function GetMessagesByIds(
  _connectionId: number,
  topic: string,
  ids: string[],
  _timesMs: number[]
): Promise<any[]> {
  return mockMqttMessages
    .filter((m) => ids.includes(m.id))
    .map((m) => ({ ...m, topic }));
}

export async function GetReceivedMessagesByIds(
  _connectionId: number,
  topic: string,
  ids: number[]
): Promise<any[]> {
  const wanted = ids.map(String);
  return mockMqttMessages
    .filter((m) => wanted.includes(m.id))
    .map((m) => ({ ...m, topic }));
}

export async function GetMemoryLimitModel(): Promise<app.MemoryLimitModel> {
  return new app.MemoryLimitModel({
    baseBytes: 1024 * 1024 * 1024,
    budgetFactorNumerator: 3,
    budgetFactorDenominator: 2,
  });
}

export async function GetMemoryStats(): Promise<app.MemoryStats> {
  return new app.MemoryStats({
    historyBytes: 34 * 1024 * 1024,
    activeConnections: 1,
  });
}

export async function GetMqttStats(): Promise<app.MqttStats> {
  return new app.MqttStats({
    totalMessagesReceived: 128,
    totalMessagesSent: 42,
    totalBytesReceived: 65536,
    totalBytesSent: 8192,
    statsByConnection: {
      1: {
        messagesReceived: 120,
        messagesSent: 40,
        bytesReceived: 62000,
        bytesSent: 7800,
      },
    },
  });
}

export async function GetPanelSizes(): Promise<models.PanelSize[]> {
  return [
    new models.PanelSize({ id: "storybook-panel", size: 360, isOpen: true }),
    new models.PanelSize({ id: "mqtt-data-panel", size: 420, isOpen: true }),
    new models.PanelSize({ id: "publish-panel", size: 360, isOpen: true }),
  ];
}

export async function GetPublishHistoriesForConnection(
  _connectionId: number
): Promise<models.PublishHistory[]> {
  return mockPublishHistory.map((entry) => new models.PublishHistory(entry));
}

export async function GetSortStates(): Promise<models.SortState[]> {
  return [
    new models.SortState({
      id: "mqtt-data-sort",
      sortCriteria: "topic",
      sortDirection: "desc",
    }),
  ];
}

export async function GetChartWindows(): Promise<models.ChartWindow[]> {
  return [];
}

export async function UpdateChartWindow(
  _id: string,
  _windowSeconds: number
): Promise<void> {}

export async function LoadOpenTabs(): Promise<models.Tab[]> {
  return [
    new models.Tab({
      id: 1,
      tabIndex: 0,
      connectionId: 1,
      connection: mockConnectionDetails,
    }),
  ];
}

export async function NewConnection(): Promise<any> {
  return appConnection({
    ...mockDisconnectedConnection,
    connectionDetails: {
      ...mockDisconnectedConnection.connectionDetails,
      id: 3,
      name: "New Storybook broker",
    },
  });
}

export async function PublishMqtt(
  _connectionId: number,
  _params: app.PublishParams
): Promise<void> {}

export async function SaveFilterHistoryEntry(
  connectionId: number,
  text: string
): Promise<models.FilterHistory> {
  return new models.FilterHistory({
    id: Date.now(),
    connectionId,
    text,
    lastUsed: new Date().toISOString(),
  });
}

export async function SavePublishHistoryEntry(
  params: app.SavePublishHistoryEntryParams
): Promise<models.PublishHistory> {
  return new models.PublishHistory({
    ...params,
    id: Date.now(),
    publishedAt: new Date().toISOString(),
  });
}

export async function StartUpdate(): Promise<void> {}
export async function Startup(
  _options: app.StartupOptions | null
): Promise<void> {}
export async function UpdateConnection(
  _connection: models.Connection | null
): Promise<void> {}
export async function UpdateOpenConnectionTabs(
  _connectionIds: number[]
): Promise<void> {}
export async function UpdatePanelSize(
  _id: string,
  _size: number,
  _isOpen: boolean
): Promise<void> {}
export async function UpdateSortState(
  _id: string,
  _sortCriteria: string,
  _sortDirection: string
): Promise<void> {}

export async function UpdateSubscription(
  _connectionId: number,
  subscription: models.Subscription
): Promise<models.Subscription | null> {
  return subscription;
}

export { mockEventSet, mockHeaders };

export async function GetPinnedTopics(
  _connectionID: number
): Promise<models.PinnedTopic[]> {
  return [];
}

export async function PinTopic(
  _connectionID: number,
  _topic: string
): Promise<void> {}

export async function UnpinTopic(
  _connectionID: number,
  _topic: string
): Promise<void> {}

export async function UnpinAllTopics(_connectionID: number): Promise<void> {}
