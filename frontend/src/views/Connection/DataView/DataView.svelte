<script lang="ts">
  import { Events } from "@wailsio/runtime";
  import * as events from "bindings/mqtt-viewer/events/models";
  import Sidebar from "./components/Sidebar/Sidebar.svelte";
  import SelectedTopicDisplay from "./components/SelectedTopicPanel/SelectedTopicPanel.svelte";
  import MqttDataPanel from "./components/MqttDataPanel/MqttDataPanel.svelte";
  import { createSelectedTopicStore } from "./stores/selected-topic-store";
  import { createPinnedTopicsStore } from "./stores/pinned-topics";
  import { createPinnedExpansionStore } from "./stores/pinned-expansion";
  import { createTopicPanelViewState } from "./stores/topic-panel-view-state";
  import { topicWindowSyncAction } from "./topic-window-sync";
  import type { Connection } from "@/stores/connections";
  import ResizableContainer from "@/components/ResizableContainer/ResizableContainer.svelte";
  import { createMatchedTopicsStore } from "./stores/matched-topics";
  import panelSizes from "@/stores/panel-sizes";
  import topicPanelDock from "@/stores/topic-panel-dock";
  import { addToast } from "@/components/Toast/Toast.svelte";
  import Button from "@/components/Button/Button.svelte";
  import IconButton from "@/components/Button/IconButton.svelte";
  import Icon from "@/components/Icon/Icon.svelte";
  import connections from "@/stores/connections";
  import tabs from "@/stores/tabs";
  import {
    ExportTopicMessages,
    ExportTopicMessagesData,
  } from "bindings/mqtt-viewer/backend/app/app";
  import ConfirmClearRetainedDialog from "./components/ConfirmClearRetainedDialog/ConfirmClearRetainedDialog.svelte";
  import ConfirmRebirthDialog from "./components/ConfirmRebirthDialog/ConfirmRebirthDialog.svelte";
  import { createRebirthFlow } from "./sparkplug-rebirth";
  import { createClearRetainedFlow, onRetainedCleared } from "./clear-retained";
  import { onDestroy, onMount } from "svelte";
  import { get } from "svelte/store";
  import { copyToClipboard } from "@/util/copy";
  import { errorMessage } from "@/util/strings";
  import {
    openChartWindow,
    openTopicWindow,
    focusTopicWindow as focusTopicWindowPopout,
  } from "@/util/popout";
  import { downloadJson } from "@/util/download";
  import envStore from "@/stores/env";

  export let connection: Connection;

  const PUBLISH_PANEL_ID = "publish-panel";
  const SELECTED_TOPIC_PANEL_ID = "selected-topic-panel";
  const SELECTED_TOPIC_PANEL_BOTTOM_ID = "selected-topic-panel-bottom";

  const selectedTopicStore = createSelectedTopicStore(
    connection.connectionDetails.id,
    connection.eventSet
  );

  // One instance per connection, owned here rather than by the panel: the
  // bottom and right docks are different DOM parents, so a dock switch
  // remounts SelectedTopicPanel and would otherwise lose the charted series,
  // the active tab and the chart controls.
  const topicPanelViewState = createTopicPanelViewState();

  const matchedTopicsStore = createMatchedTopicsStore(
    connection.connectionDetails.id
  );

  // One instance per connection, shared by the topic panel and the selected
  // topic panel so the pin glyph, the block and the menus cannot disagree.
  const pinnedTopicsStore = createPinnedTopicsStore(
    connection.connectionDetails.id
  );
  // What is open inside the pinned block. Lives here, beside the pins, so it
  // outlives the tree and the data panel. A pin's entry is forgotten once it
  // is unpinned so the saved state cannot grow without bound, but only against a
  // pin list read back from the database. Every unpin, here or in another
  // window, ends in that read, whereas the local list is empty until the
  // first load and wrong while a failed write is being undone, and pruning
  // against either would throw away branches the user still has open.
  const pinnedExpansionStore = createPinnedExpansionStore(
    connection.connectionDetails.id
  );
  const stopPruningPinnedExpansion = pinnedTopicsStore.onChange(
    (change, order) => {
      if (change.kind === "loaded") pinnedExpansionStore.prune(order);
    }
  );
  onDestroy(stopPruningPinnedExpansion);

  $: selectedTopicIsPinned =
    $selectedTopicStore.selectedTopic !== null &&
    $pinnedTopicsStore.set.has($selectedTopicStore.selectedTopic);

  $: connection.connectionState,
    (() => {
      if (connection.connectionState === "disconnected") {
        matchedTopicsStore.clearCache();
        selectedTopicStore.deselectTopic();
      }
    })();

  let publishPanelWidth: number;
  let selectedTopicPanelWidth: number;

  let isPublishPanelOpen =
    $panelSizes.resizablePanelSizes["publish-panel"]?.isOpen ?? true;
  $: isSelectedTopicPanelOpen = $selectedTopicStore.selectedTopic !== null;
  $: dockMode = $topicPanelDock.mode;
  // Mutually exclusive by construction (derived from the same dockMode), so
  // at most one SelectedTopicPanel instance ever mounts: the layout still
  // needs two {#if} sites below because "right" and "bottom" live in
  // different DOM parents (outer row vs. the middle column), but exactly one
  // of these two flags - or neither, in "window" mode - can ever be true.
  $: renderedDockSide = isSelectedTopicPanelOpen
    ? dockMode === "right" || dockMode === "bottom"
      ? dockMode
      : null
    : null;
  $: isDockedRight = renderedDockSide === "right";
  $: isDockedBottom = renderedDockSide === "bottom";
  // Escape hatch while the panel lives in its own window: without it the
  // main window has no dock UI at all, and a lost pop-out would strand the
  // user. Shown for the whole of "window" mode, selection or not, because
  // with nothing selected there is no other dock UI to reach for. Rendered
  // where the panel would dock on the right.
  $: showWindowModeHatch = dockMode === "window";
  const WINDOW_MODE_HATCH_WIDTH = 36;
  $: isPublishDisabled = connection.connectionState !== "connected";
  $: isConnecting =
    connection.connectionState === "connecting" ||
    connection.connectionState === "reconnecting";
  // Fresh tab that has never connected this session: prompt to connect
  // instead of showing an empty topic tree. Once connected (or after a first
  // connect that left retained data), show the tree.
  $: showNotConnectedState =
    !connection.firstConnectedThisSessionAtMs &&
    connection.connectionState !== "connected";

  const connect = async () => {
    try {
      await connections.connect(connection.connectionDetails.id);
    } catch (e) {
      addToast({
        data: {
          title: "Failed to connect",
          description: errorMessage(e),
          type: "error",
        },
      });
    }
  };

  // Unfortunately I can't get the behaviour I'd like due
  // to fit-content/flex limitations, so I'm manually calculating the
  // width of data view to make it behave correctly. Only mode "right" takes
  // width away from the data view; "bottom" only takes height, and "window"
  // renders no docked panel in the main window at all.
  $: getDataViewWidth = (params: {
    rootAppWidth: number;
    publishPanelWidth: number;
    isDockedRight: boolean;
    selectedTopicPanelWidth: number;
    showWindowModeHatch: boolean;
  }) => {
    let selectedWidth = params.isDockedRight
      ? params.selectedTopicPanelWidth
      : params.showWindowModeHatch
        ? WINDOW_MODE_HATCH_WIDTH
        : 0;

    return params.rootAppWidth - params.publishPanelWidth - selectedWidth;
  };

  $: dataViewWidth = getDataViewWidth({
    rootAppWidth: $panelSizes.rootWindowWidth,
    publishPanelWidth,
    isDockedRight,
    selectedTopicPanelWidth,
    showWindowModeHatch,
  });

  // Only the active tab drives the pop-out: background tabs keep their
  // DataView mounted (display: none in Connection.svelte), so without this
  // guard a global switch to "window" mode would spawn a pop-out for every
  // tab that has a topic selected.
  $: isActiveTab =
    $tabs.selectedTab === connection.connectionDetails.id &&
    !$tabs.isNewTabSelected;

  // When docked in a separate window, the pop-out follows topic selection in
  // this (main) window, like DevTools follows the page: open the window if
  // needed and emit the topic (including empty, on deselect) whenever it
  // changes while mode is "window". The topic also rides along in the open
  // params so a freshly created window can seed itself from its URL; the
  // event alone would be dropped by a webview that hasn't mounted yet.
  let lastEmittedTopic: string | null | undefined = undefined;

  const emitTopicWindowSelect = (topic: string | null) =>
    Events.Emit(events.GlobalEvent.TopicWindowSelect, {
      connectionId: connection.connectionDetails.id,
      topic: topic ?? "",
    });

  $: {
    const topic = $selectedTopicStore.selectedTopic;
    switch (
      topicWindowSyncAction({
        dockMode,
        isActiveTab,
        topic,
        lastEmittedTopic,
      })
    ) {
      case "reset":
        // Reset so switching back to "window" mode (or back to this tab)
        // re-sends the current topic.
        lastEmittedTopic = undefined;
        break;
      case "emit":
        // Deselect, or "window" mode restored with nothing selected: tell a
        // pop-out that is already open, but never open one for no topic.
        lastEmittedTopic = topic;
        emitTopicWindowSelect(topic);
        break;
      case "open-and-emit":
        lastEmittedTopic = topic;
        openTopicWindow({
          connectionId: connection.connectionDetails.id,
          topic: topic ?? "",
        })
          .then(() => emitTopicWindowSelect(topic))
          .catch((e) => {
            addToast({
              data: {
                title: "Failed to open topic window",
                description: errorMessage(e),
                type: "error",
              },
            });
            // Never strand the user in "window" mode with no window: fall
            // back to the last docked side so the panel comes back here.
            topicPanelDock.setMode($topicPanelDock.lastDockedSide);
          });
        break;
    }
  }

  const focusTopicWindow = async () => {
    try {
      await focusTopicWindowPopout({
        connectionId: connection.connectionDetails.id,
        topic: $selectedTopicStore.selectedTopic ?? "",
      });
    } catch (e) {
      addToast({
        data: {
          title: "Failed to focus topic window",
          description: errorMessage(e),
          type: "error",
        },
      });
    }
  };

  // Clearing a retained message publishes an empty retained message, which
  // every other client on the broker sees. It used to fire on a single click
  // with no confirmation; both the single-topic and branch cases now route
  // through the dialog below.
  //
  // The panel owns the topic tree and the graph, so it is what has to be told
  // a marker is stale. Absent while the "not connected" state is showing.
  let dataPanel: MqttDataPanel | undefined;

  const clearRetained = createClearRetainedFlow(
    connection.connectionDetails.id,
    { onCleared: (topics) => dataPanel?.markRetainedCleared(topics) }
  );
  const { isOpen: isClearRetainedOpen, request: clearRetainedRequest } =
    clearRetained;

  // "Publish to topic…" from any topic menu opens the sidebar's publish view
  // on that topic. The payload starts from the topic's latest value in the
  // tree store, which also backs the selected-topic panel, so all three
  // surfaces prefill the same text. Absent while "not connected" is showing,
  // which is also when publishing cannot work.
  let sidebar: Sidebar | undefined;
  const publishToTopic = (topic: string) => {
    sidebar?.openForTopic(
      topic,
      dataPanel?.getPublishPrefill(topic) ?? { payload: "", retain: false }
    );
  };

  // Sparkplug rebirth requests command a live edge node, so every surface
  // (tree rows, the bulk banner, the payload banner) confirms through here.
  const rebirth = createRebirthFlow(connection.connectionDetails.id);
  const { isOpen: isRebirthOpen, request: rebirthRequest } = rebirth;

  // This is how clears done in the pop-out window reach this window's tree
  // and graph: the pop-out is a separate webview with no access to dataPanel.
  let unlistenRetainedCleared: (() => void) | null = null;
  onMount(() => {
    unlistenRetainedCleared = onRetainedCleared(
      connection.connectionDetails.id,
      (topics) => dataPanel?.markRetainedCleared(topics)
    );
  });
  onDestroy(() => {
    unlistenRetainedCleared?.();
  });

  const copyTopicPath = async (topic: string) => {
    try {
      await copyToClipboard(topic);
    } catch (e) {
      addToast({
        data: {
          title: "Failed to copy topic path",
          description: errorMessage(e),
          type: "error",
        },
      });
    }
  };

  const exportTopicMessages = async (topic: string) => {
    try {
      if (get(envStore).isServerMode) {
        // Headless there is no native save dialog: the backend returns the
        // JSON and a default filename, and the browser downloads it.
        const payload = await ExportTopicMessagesData(
          connection.connectionDetails.id,
          topic
        );
        downloadJson(payload.filename, payload.json);
        addToast({
          data: {
            title: "Messages exported",
            description: payload.filename,
            descriptionStyle: "code",
            type: "success",
          },
        });
        return;
      }
      const path = await ExportTopicMessages(
        connection.connectionDetails.id,
        topic
      );
      if (path !== "") {
        addToast({
          data: {
            title: "Messages exported",
            description: path,
            descriptionStyle: "code",
            type: "success",
          },
        });
      }
    } catch (e) {
      addToast({
        data: {
          title: "Failed to export messages",
          description: errorMessage(e),
          type: "error",
        },
      });
    }
  };
</script>

<div class="flex flex-col w-full h-full max-h-full max-w-full">
  <div class="flex grow w-full min-h-0">
    <ResizableContainer
      id={PUBLISH_PANEL_ID}
      resizeEdge="right"
      collapsed={!isPublishPanelOpen}
      minSize={275}
      maxSize={isDockedRight
        ? $panelSizes.rootWindowWidth / 3
        : $panelSizes.rootWindowWidth / 2}
      bind:width={publishPanelWidth}
    >
      <Sidebar
        bind:this={sidebar}
        {connection}
        {isPublishDisabled}
        getTopicMatchesSubscription={matchedTopicsStore.getTopicMatch}
        isOpen={isPublishPanelOpen}
        open={() => (isPublishPanelOpen = true)}
        close={() => (isPublishPanelOpen = false)}
      />
    </ResizableContainer>
    <!-- basis-0: takes whatever the side panels leave, whatever its content
         would like to be. -->
    <div class="flex flex-col grow basis-0 min-w-0 min-h-0">
      <div
        class="grow min-h-0 max-w-full overflow-x-hidden overflow-y-auto"
      >
        {#if showNotConnectedState}
          <div
            class="size-full flex flex-col items-center justify-center gap-4 bg-elevation-0 text-secondary-text"
          >
            <Icon type="disconnected" size={32} />
            <div class="text-lg text-emphasis">Not connected</div>
            <div class="text-base max-w-[320px] text-center">
              Connect to this broker to start browsing topics and messages.
            </div>
            <Button on:click={connect} disabled={isConnecting}>
              {isConnecting ? "Connecting…" : "Connect"}
            </Button>
          </div>
        {:else}
          <MqttDataPanel
            bind:this={dataPanel}
            {connection}
            {selectedTopicStore}
            {pinnedTopicsStore}
            {pinnedExpansionStore}
            isTabActive={isActiveTab}
            width={dataViewWidth}
            {copyTopicPath}
            {exportTopicMessages}
            onClearRetained={clearRetained.requestClear}
            onClearRetainedBelow={clearRetained.requestClearBelow}
            onPublishToTopic={publishToTopic}
            onRequestRebirth={rebirth.requestRebirth}
          />
        {/if}
      </div>
      {#if isDockedBottom}
        <ResizableContainer
          id={SELECTED_TOPIC_PANEL_BOTTOM_ID}
          resizeEdge="top"
          minSize={220}
          defaultSize={320}
          maxSize={(2 * $panelSizes.rootWindowHeight) / 3}
        >
          <SelectedTopicDisplay
            connectionId={connection.connectionDetails.id}
            {selectedTopicStore}
            viewState={topicPanelViewState}
            {exportTopicMessages}
            {copyTopicPath}
            isPinned={selectedTopicIsPinned}
            onTogglePin={(topic) => pinnedTopicsStore.toggle(topic)}
            onClearRetained={clearRetained.requestClear}
            onClearRetainedBelow={clearRetained.requestClearBelow}
            onPublishToTopic={publishToTopic}
            onRequestRebirth={rebirth.requestRebirth}
            firstConnectedAtMs={connection.firstConnectedThisSessionAtMs ?? 0}
            mqttVersion={connection.connectionDetails.mqttVersion === "3"
              ? "3"
              : "5"}
            openChartWindow={(topic, fields) =>
              openChartWindow({
                connectionId: connection.connectionDetails.id,
                topic,
                fields,
              })}
            dockMode={$topicPanelDock.mode}
            onSetDockMode={(mode) => topicPanelDock.setMode(mode)}
          />
        </ResizableContainer>
      {/if}
    </div>
    {#if isDockedRight}
      <ResizableContainer
        id={SELECTED_TOPIC_PANEL_ID}
        resizeEdge="left"
        minSize={275}
        maxSize={isPublishPanelOpen
          ? $panelSizes.rootWindowWidth / 3
          : $panelSizes.rootWindowWidth / 2}
        bind:width={selectedTopicPanelWidth}
      >
        <SelectedTopicDisplay
          connectionId={connection.connectionDetails.id}
          {selectedTopicStore}
          viewState={topicPanelViewState}
          {exportTopicMessages}
          {copyTopicPath}
          isPinned={selectedTopicIsPinned}
          onTogglePin={(topic) => pinnedTopicsStore.toggle(topic)}
          onClearRetained={clearRetained.requestClear}
          onClearRetainedBelow={clearRetained.requestClearBelow}
          onPublishToTopic={publishToTopic}
          onRequestRebirth={rebirth.requestRebirth}
          firstConnectedAtMs={connection.firstConnectedThisSessionAtMs ?? 0}
          mqttVersion={connection.connectionDetails.mqttVersion === "3"
            ? "3"
            : "5"}
          openChartWindow={(topic, fields) =>
            openChartWindow({
              connectionId: connection.connectionDetails.id,
              topic,
              fields,
            })}
          dockMode={$topicPanelDock.mode}
          onSetDockMode={(mode) => topicPanelDock.setMode(mode)}
        />
      </ResizableContainer>
    {/if}
    {#if showWindowModeHatch}
      <div
        class="flex flex-col items-center gap-1 py-2 shrink-0
          border-l-[1px] border-l-outline bg-elevation-1"
        style:width={`${WINDOW_MODE_HATCH_WIDTH}px`}
      >
        {#if isSelectedTopicPanelOpen}
          <!-- Only with a topic selected: with none there is no pop-out to
               focus, and focusing would open an empty one. -->
          <IconButton
            tooltipText="Focus window"
            tooltipPlacement="left"
            onClick={focusTopicWindow}
          >
            <Icon type="popOut" size={16} />
          </IconButton>
        {/if}
        <IconButton
          tooltipText="Dock here"
          tooltipPlacement="left"
          onClick={() => topicPanelDock.setMode($topicPanelDock.lastDockedSide)}
        >
          <Icon
            type={$topicPanelDock.lastDockedSide === "bottom"
              ? "dockBottom"
              : "dockRight"}
            size={16}
          />
        </IconButton>
        <div class="grow flex items-center justify-center min-h-0">
          <span
            class="text-xs text-secondary-text whitespace-nowrap [writing-mode:vertical-rl]"
          >
            Topic panel opens in its own window
          </span>
        </div>
      </div>
    {/if}
  </div>
</div>

<!-- One dialog for every surface: the tree menu, the graph menu, and the
     selected-topic panel all raise their clear requests here, so the
     confirmation wording and the clear itself cannot drift between them. -->
<ConfirmClearRetainedDialog
  isOpen={isClearRetainedOpen}
  topic={$clearRetainedRequest.topic}
  count={$clearRetainedRequest.count}
  topics={$clearRetainedRequest.topics}
  busy={$clearRetainedRequest.busy}
  onConfirm={clearRetained.confirm}
/>

<ConfirmRebirthDialog
  isOpen={isRebirthOpen}
  targets={$rebirthRequest.targets}
  busy={$rebirthRequest.busy}
  sent={$rebirthRequest.sent}
  connected={connection.connectionState === "connected"}
  onConfirm={rebirth.confirm}
/>
