import {
  ConnectMqtt,
  DisconnectMqtt,
  DeleteConnection,
  UpdateConnection,
  GetAllConnections,
  NewConnection,
} from "bindings/mqtt-viewer/backend/app/app";
import { get, writable } from "svelte/store";
import * as events from "bindings/mqtt-viewer/events/models";
import type * as app from "bindings/mqtt-viewer/backend/app/models";
import { Events } from "@wailsio/runtime";
import { errorMessage } from "@/util/strings";
import tabsStore from "@/stores/tabs";
import subscriptionsStore, { type Subscription } from "./subscriptions";
import { markSaved } from "./last-saved";
import type { DeepOmit } from "@/util/types";
//@ts-ignore - unsure why this is throwing type errors
import { addToast } from "@/components/Toast/Toast.svelte";
import tabs from "@/stores/tabs";
import subscriptions from "./subscriptions";
import protoState from "./proto-state";

export type ConnectionState =
  | "connected"
  | "disconnected"
  | "connecting"
  | "reconnecting"
  | "error";

type AppConnection = DeepOmit<
  DeepOmit<app.Connection, "subscriptions" | "isConnected">,
  "convertValues"
>;

// The generated bindings type Go time.Time as a string. The store converts
// lastConnectedAt to a Date once (see getConnectionFromAppConnection) so the
// UI can compare and format it without re-parsing.
export type Connection = Omit<AppConnection, "connectionDetails"> & {
  connectionDetails: Omit<
    AppConnection["connectionDetails"],
    "lastConnectedAt"
  > & { lastConnectedAt: Date | null };
} & {
  connectionString: string;
  protoLoadError?: string;
  connectionState: ConnectionState;
  showDataPageWhileDisconnected: boolean;
  firstConnectedThisSessionAtMs?: number;
  latencyMs?: number;
  // Set when connectionState is "error", cleared on the next connect
  // attempt. Lets the UI show why the last attempt failed after the toast
  // that reported it has gone.
  lastConnectionError?: string;
  // True only for a connection just created this session, until its details
  // dialog has been shown once (see acknowledgeConnectionCreated).
  justCreated?: boolean;
  // Set when something outside the connection's tab asks for its details
  // dialog, such as the edit button on a Home or new-tab tile. Cleared once
  // the row has opened the dialog (see acknowledgeEditRequest).
  editRequested?: boolean;
};

interface ConnectionStore {
  connections: {
    [connId: number]: Connection;
  };
}

const { subscribe, set, update } = writable<ConnectionStore>({
  connections: {},
});

const init = async () => {
  try {
    // First fetch: learn which connections exist plus their config/event sets.
    // Connections are seeded as "disconnected" here; live "connected" state is
    // applied via updateConnectionState *after* listeners are registered (below)
    // so no transition is lost in the gap and the session bookkeeping the seed
    // depends on is populated.
    let { connections: appConnections } = await GetAllConnections();
    const connections: ConnectionStore["connections"] = {};
    const connectionsArray: Connection[] = [];
    Object.keys(appConnections).forEach((id) => {
      const connId = parseInt(id);
      const appConn = appConnections[id as `${number}`];
      if (!appConn) return;
      const connection = getConnectionFromAppConnection(appConn);
      connections[connId] = connection;
      connectionsArray.push(connection);
    });

    set({
      connections: connections,
    });

    // Register per-connection listeners BEFORE reading live connection state, so
    // a transition that lands while we set up can't slip through the gap. Ids
    // are only known from the snapshot above, so we register here and then
    // re-read the snapshot to seed authoritative state.
    for (const connection of connectionsArray) {
      registerConnectionEvents(connection);
    }
    Events.On(events.GlobalEvent.ConnectionDeleted, async (e) => {
      const id: number = e.data;
      await tabs.closeTab(id);
      await subscriptions.removeConnection(id);
      protoState.removeConnection(id);
      update((store) => {
        delete store.connections[id];
        return store;
      });
    });

    // Re-fetch now that listeners are live and seed the already-connected
    // connections through updateConnectionState, so firstConnectedThisSessionAtMs,
    // lastConnectedAt and showDataPageWhileDisconnected are set. DataView's
    // never-connected prompt and MessageTimeline's time lower-bound depend on
    // these — a bare "connected" seed with firstConnectedThisSessionAtMs unset
    // shows the connect prompt after a later disconnect and a 1970 timeline
    // bound. Any transition after this read is delivered by the now-registered
    // listeners. On a cold main-window start nothing is connected, so this loop
    // is a no-op and launch behavior is unchanged.
    const { connections: liveConnections } = await GetAllConnections();
    Object.keys(liveConnections).forEach((id) => {
      const connId = parseInt(id);
      if (liveConnections[id as `${number}`]?.isConnected) {
        updateConnectionState(connId, "connected");
      }
    });
  } catch (e) {
    console.error(e);
  }
};

const getConnectionFromAppConnection = (appConnection: app.Connection) => {
  const typedAppConn = appConnection as Required<app.Connection>;
  const conn: Connection = {
    ...typedAppConn,
    connectionString: getConnectionString(
      typedAppConn.connectionDetails as Connection["connectionDetails"]
    ),
    // Always seed "disconnected" here. Live "connected" state (for windows or
    // instances created *after* connecting — broker status, chart — since Wails
    // events only fire on state *changes*) is applied by init() via
    // updateConnectionState once listeners are registered, so the session
    // bookkeeping (firstConnectedThisSessionAtMs, lastConnectedAt,
    // showDataPageWhileDisconnected) is populated rather than left stale.
    connectionState: "disconnected" as ConnectionState,
    showDataPageWhileDisconnected: false,
    connectionDetails: {
      ...(typedAppConn.connectionDetails as Connection["connectionDetails"]),
      lastConnectedAt: !!typedAppConn.connectionDetails.lastConnectedAt
        ? new Date(typedAppConn.connectionDetails.lastConnectedAt)
        : null,
    },
  };
  return conn;
};

const registerConnectionEvents = (connection: Connection) => {
  const {
    connectionDetails: { id, name },
  } = connection;
  Events.On(connection.eventSet.mqttConnected, () => {
    console.log(id, name, "connected");
    updateConnectionState(connection.connectionDetails.id, "connected");
  });
  Events.On(connection.eventSet.mqttConnecting, () => {
    console.log(id, name, "connecting");
    updateConnectionState(connection.connectionDetails.id, "connecting");
  });
  Events.On(connection.eventSet.mqttReconnecting, (e) => {
    const err = e.data;
    console.log(id, name, "reconnecting");
    updateConnectionState(connection.connectionDetails.id, "reconnecting");
    if (!!err) {
      addToast({
        data: {
          title: `Disconnect [${connection.connectionDetails.name}]`,
          description: err,
          type: "error",
        },
      });
    }
  });
  Events.On(connection.eventSet.mqttDisconnected, (e) => {
    const err = e.data;
    console.log(id, name, "disconnected");
    updateConnectionState(connection.connectionDetails.id, "disconnected");
    if (!!err) {
      addToast({
        data: {
          title: `Disconnect [${connection.connectionDetails.name}]`,
          description: err,
          type: "error",
        },
      });
    }
  });
  Events.On(connection.eventSet.mqttLatency, (e) => {
    const latencyMs = e.data;
    if (latencyMs) {
      update((store) => {
        const thisConnection =
          store.connections[connection.connectionDetails.id];
        if (!thisConnection) {
          console.warn("latency value received for non-existant connection");
          return store;
        }
        thisConnection.latencyMs = latencyMs;
        return store;
      });
    }
  });
};

const updateConnectionState = (
  connectionId: number,
  connectionState: ConnectionState
) => {
  const now = new Date();
  update((store) => {
    console.log(
      "updating connection state",
      connectionId,
      connectionState,
      store
    );
    const existingConnection = store.connections[connectionId];
    store.connections[connectionId] = {
      ...existingConnection,
      connectionDetails: {
        ...existingConnection.connectionDetails,
      },
      connectionState,
    };
    if (
      connectionState === "disconnected" &&
      existingConnection.connectionState === "connected"
    ) {
      store.connections[connectionId].connectionDetails.lastConnectedAt = now;
      store.connections[connectionId].latencyMs = undefined;
    }
    if (connectionState === "connected") {
      store.connections[connectionId].connectionDetails.lastConnectedAt = now;
      store.connections[connectionId].showDataPageWhileDisconnected = true;
    }
    if (connectionState === "connecting" || connectionState === "connected") {
      store.connections[connectionId].lastConnectionError = undefined;
    }
    if (
      connectionState === "connected" &&
      !store.connections[connectionId].firstConnectedThisSessionAtMs
    ) {
      store.connections[connectionId].firstConnectedThisSessionAtMs =
        now.getTime();
    }
    return store;
  });
};

// The details object each connection's latest optimistic update wrote. A
// failed update rolls back only while its own write is still the latest:
// with call A pending, call B succeeding and then A failing, restoring A's
// pre-call snapshot would clobber B's saved result. Tracked here rather than
// by comparing store.connections[id].connectionDetails, because
// updateConnectionState copies that object on every state change.
const latestDetailsWrite = new Map<number, Connection["connectionDetails"]>();

const updateConnectionDetails = async (
  connectionDetails: Connection["connectionDetails"]
) => {
  const connectionId = connectionDetails.id;
  const previous = get({ subscribe }).connections[connectionId];
  const previousWrite = latestDetailsWrite.get(connectionId);
  const connectionString = getConnectionString(connectionDetails);
  latestDetailsWrite.set(connectionId, connectionDetails);
  update((store) => {
    const existingConnection = store.connections[connectionId];
    store.connections[connectionId] = {
      ...existingConnection,
      connectionDetails,
      connectionString,
    };
    return store;
  });
  try {
    console.log("updating connection details", connectionDetails);
    await UpdateConnection(
      connectionDetails as unknown as app.Connection["connectionDetails"]
    );
    markSaved(connectionDetails.id);
    if (latestDetailsWrite.get(connectionId) === connectionDetails) {
      latestDetailsWrite.delete(connectionId);
    }
  } catch (e) {
    console.error(e);
    // A later call has written since; its value stands.
    if (latestDetailsWrite.get(connectionId) !== connectionDetails) {
      throw e;
    }
    if (previousWrite === undefined) {
      latestDetailsWrite.delete(connectionId);
    } else {
      latestDetailsWrite.set(connectionId, previousWrite);
    }
    // Roll back only the details this call changed. Restoring the whole
    // pre-call connection object would also undo anything that landed during
    // the await (a connection-state change, latency, errors), so take the
    // current entry and swap its details back. lastConnectedAt is stamped by
    // updateConnectionState rather than by this call, so keep the newer one.
    if (previous) {
      update((store) => {
        const current = store.connections[connectionId];
        if (!current) return store;
        store.connections[connectionId] = {
          ...current,
          connectionDetails: {
            ...previous.connectionDetails,
            lastConnectedAt: current.connectionDetails.lastConnectedAt,
          },
          connectionString: previous.connectionString,
        };
        return store;
      });
    }
    throw e;
  }
};

const addConnection = async () => {
  try {
    const newConnection = (await NewConnection()) as unknown as Connection;
    registerConnectionEvents(newConnection);
    const subs = (newConnection.connectionDetails as any)
      .subscriptions as Subscription[];
    const connectionString = getConnectionString(
      newConnection.connectionDetails
    );
    const connectionId = newConnection.connectionDetails.id;
    update((store) => {
      store.connections[newConnection.connectionDetails.id] = {
        ...newConnection,
        connectionString,
        connectionState: "disconnected",
        showDataPageWhileDisconnected: false,
        justCreated: true,
      };
      return store;
    });
    subscriptionsStore.addNewConnectionSubRecords(connectionId, subs);
    await tabsStore.addTab(connectionId);
  } catch (e) {
    throw e;
  }
};

const deleteConnection = async (id: number) => {
  try {
    await DeleteConnection(id);
    subscriptionsStore.removeConnection(id);
    protoState.removeConnection(id);
    update((store) => {
      delete store.connections[id];
      return store;
    });
  } catch (e) {
    throw e;
  }
};

const connect = async (connectionId: number) => {
  console.log("connecting", connectionId);
  try {
    await ConnectMqtt(connectionId);
  } catch (e) {
    setConnectionError(connectionId, toErrorMessage(e));
    throw e;
  }
};

// toErrorMessage normalises whatever a rejected binding call throws into a
// displayable string (see errorMessage: it also unwraps the runtime's JSON
// error envelope), so the connection's stored error reads as a sentence.
const toErrorMessage = (e: unknown): string => errorMessage(e);

// setConnectionError records why the last connect attempt failed, so the UI
// still shows it after the toast that reported it disappears. Cleared on the
// next connect attempt (updateConnectionState, on "connecting"/"connected").
const setConnectionError = (connectionId: number, message: string) => {
  update((store) => {
    const existingConnection = store.connections[connectionId];
    if (!existingConnection) return store;
    // A newer attempt may have already connected (or started connecting)
    // between this rejection firing and reaching here. Don't clobber that
    // with a stale failure.
    if (
      existingConnection.connectionState === "connected" ||
      existingConnection.connectionState === "connecting"
    ) {
      return store;
    }
    store.connections[connectionId] = {
      ...existingConnection,
      connectionState: "error",
      lastConnectionError: message,
    };
    return store;
  });
};

const disconnect = async (connectionId: number) => {
  try {
    await DisconnectMqtt(connectionId);
  } catch (e) {
    throw e;
  }
};

// The two flags that ask a connection's row to open its details dialog once
// the row is mounted. Each is cleared as soon as the dialog opens, so it
// doesn't reopen on every remount.
type OpenDetailsFlag = "justCreated" | "editRequested";

const setOpenDetailsFlag = (
  connectionId: number,
  flag: OpenDetailsFlag,
  value: boolean
) => {
  update((store) => {
    const connection = store.connections[connectionId];
    if (!connection || !!connection[flag] === value) return store;
    store.connections[connectionId] = { ...connection, [flag]: value };
    return store;
  });
};

// Clears the just-created flag once the details dialog has auto-opened.
const acknowledgeConnectionCreated = (connectionId: number) =>
  setOpenDetailsFlag(connectionId, "justCreated", false);

// Asks the connection's row to open its details dialog. Used by the tiles on
// Home and the new-tab page, which select the tab but don't own the dialog.
const requestEdit = (connectionId: number) =>
  setOpenDetailsFlag(connectionId, "editRequested", true);

// Clears that request once the dialog has opened.
const acknowledgeEditRequest = (connectionId: number) =>
  setOpenDetailsFlag(connectionId, "editRequested", false);

const toggleShowDataPageWhileDisconnected = (
  connectionId: number,
  on: boolean
) => {
  update((store) => {
    const existingConnection = store.connections[connectionId];
    store.connections[connectionId] = {
      ...existingConnection,
      showDataPageWhileDisconnected: on,
    };
    return store;
  });
};

// Mirrors a group change the backend already persisted (assign, or a group
// delete ungrouping its members) in one store update.
const setGroupLocally = (connectionIds: number[], groupId: number | null) => {
  update((store) => {
    for (const id of connectionIds) {
      const connection = store.connections[id];
      if (!connection) continue;
      store.connections[id] = {
        ...connection,
        connectionDetails: { ...connection.connectionDetails, groupId },
      };
    }
    return store;
  });
};

export default {
  subscribe,
  init,
  addConnection,
  updateConnectionDetails,
  deleteConnection,
  toggleShowDataPageWhileDisconnected,
  acknowledgeConnectionCreated,
  requestEdit,
  acknowledgeEditRequest,
  setGroupLocally,
  connect,
  disconnect,
};

const getConnectionString = (connection: Connection["connectionDetails"]) => {
  const isWs = connection.protocol === "ws" || connection.protocol === "wss";
  const wsPath = isWs && connection.websocketPath
    ? "/" + connection.websocketPath.replace(/^\/+/, "")
    : "";
  return `${connection.protocol}://${
    !!connection.username ? connection.username + "@" : ""
  }${connection.host}:${connection.port}${wsPath}`;
};
