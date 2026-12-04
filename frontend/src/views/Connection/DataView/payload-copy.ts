import { formatPayload } from "@/components/CodeEditor/formatting";
import type { MqttData } from "./components/MqttDataPanel/stores/mqtt-data";
import { getMqttDataChild } from "./components/MqttDataPanel/stores/mqtt-data-levels";

/**
 * Shared payload-copy rules for the list tree, the graph, and the
 * selected-topic panel, so the three surfaces produce the same text.
 */

/**
 * Format a payload the way the selected-topic panel does by default: JSON is
 * pretty-printed, anything else is copied as-is. Mirrors the auto-format effect
 * in SelectedTopicPanel.
 */
export const formatPayloadForCopy = (payload: string): string => {
  try {
    JSON.parse(payload);
  } catch {
    return payload;
  }
  return formatPayload(payload, "json-prettier");
};

/**
 * Walk a full topic path to its node, or null if it isn't in the tree. Levels
 * are matched as own keys only, so a topic such as "toString" or
 * "constructor/x" never resolves to an Object.prototype member.
 */
export const findTopicNode = (
  data: MqttData,
  topic: string
): MqttData[string] | null => {
  const levels = topic.split("/");
  let current: MqttData = data;
  for (let i = 0; i < levels.length; i++) {
    const node = getMqttDataChild(current, levels[i]);
    if (node === undefined) return null;
    if (i === levels.length - 1) return node;
    current = node.children;
  }
  return null;
};

/**
 * Find a topic's latest payload in the tree store.
 *
 * The store caches the payload already utf8-decoded by the same path the
 * selected-topic store uses, and protobuf/Sparkplug payloads are decoded to
 * JSON in Go before they ever reach us. So this needs no fetch and no bridge
 * call, which is what makes it cheap enough to run when a context menu opens.
 *
 * Returns null for a topic with no value of its own (an intermediate branch
 * node) or one that isn't in the tree.
 */
export const findTopicPayload = (
  data: MqttData,
  topic: string
): string | null => findTopicNode(data, topic)?.message ?? null;

/**
 * Whether a topic holds a retained message, as far as the tree store knows.
 * Used to decide whether the clear action is enabled. The backend is
 * authoritative for counting and clearing; this only drives the menu.
 */
export const findTopicIsRetained = (data: MqttData, topic: string): boolean =>
  findTopicNode(data, topic)?.isRetained ?? false;

/** What "Publish to topic…" starts the publish view from. */
export interface PublishPrefill {
  /** The latest payload, formatted like a copy; "" for a branch node. */
  payload: string;
  retain: boolean;
}

/**
 * The starting point for "Publish to topic…": the topic's latest payload,
 * formatted the same way Copy payload formats it, and its retained flag, so a
 * value can be tweaked and sent straight back. A topic with no value of its
 * own (an intermediate branch node, or one not in the tree) starts empty and
 * not retained.
 */
export const getPublishPrefill = (
  data: MqttData,
  topic: string
): PublishPrefill => {
  const node = findTopicNode(data, topic);
  const payload = node?.message ?? null;
  return {
    payload: payload === null ? "" : formatPayloadForCopy(payload),
    retain: node?.isRetained ?? false,
  };
};
