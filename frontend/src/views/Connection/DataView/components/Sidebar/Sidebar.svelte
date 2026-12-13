<script lang="ts">
  import type * as models from "bindings/mqtt-viewer/backend/models/models";
  import type { Connection } from "@/stores/connections";
  import { getConnectionIdContext } from "@/views/Connection/contexts/connection-id";
  import { createPublishStore } from "../PublishPanel/stores/publish-details";
  import {
    createPublishHistoryStore,
    type PublishHistory,
  } from "../PublishPanel/stores/publish-history";
  import { createCollectionsStore } from "./stores/collections";
  import SidebarTopBar from "./components/SidebarTopBar.svelte";
  import SidebarCollapsedRail from "./components/SidebarCollapsedRail.svelte";
  import ConnectionRow from "./components/ConnectionRow.svelte";
  import NewMessageRow from "./components/NewMessageRow.svelte";
  import CollectionsSection from "./components/CollectionsSection.svelte";
  import HistorySection from "./components/HistorySection.svelte";
  import PublishView from "./components/PublishView.svelte";
  import SearchMessagesModal from "./components/SearchMessagesModal.svelte";
  import collectionCollapse from "@/stores/collection-collapse";
  import { twMerge } from "tailwind-merge";
  import { writable } from "svelte/store";

  export let connection: Connection;
  export let isOpen: boolean;
  export let isPublishDisabled: boolean;
  export let open: () => void;
  export let close: () => void;
  export let getTopicMatchesSubscription: (
    topic: string
  ) => Promise<models.Subscription | null>;

  const connectionId = getConnectionIdContext();
  const publishStore = createPublishStore(connectionId);
  const publishHistoryStore = createPublishHistoryStore(
    connectionId,
    publishStore
  );
  const collectionsStore = createCollectionsStore(connectionId);

  let page: "library" | "publish" = "library";
  let isSearchOpen = writable(false);
  const openSearch = () => ($isSearchOpen = true);

  // Opens the publish view on a draft. With a collectionId the draft is
  // retargeted to that folder, which is expanded so the saved row is visible.
  const openNewMessage = (collectionId?: number) => {
    // Keep an in-progress draft; only reset when the editor holds a saved
    // message's scratch copy (or has never been touched).
    if ($publishStore.sourceMessageId !== null) {
      publishStore.setSource(null);
    }
    if (collectionId !== undefined) {
      publishStore.setPendingCollection(collectionId);
      collectionCollapse.expand(collectionId);
    }
    page = "publish";
  };

  const openSavedMessage = (message: models.CollectionMessage) => {
    publishStore.setSource(message);
    open();
    page = "publish";
  };

  const openHistoryEntry = (entry: PublishHistory[number]) => {
    publishStore.setSource(null);
    publishHistoryStore.setPublishDetailsFromHistoryEntry(
      entry as models.PublishHistory
    );
    open();
    page = "publish";
  };

  /**
   * Opens the publish view on a fresh draft addressed to one topic, starting
   * from that topic's latest payload. Raised from a topic's context menu
   * ("Publish to topic…"), so a value can be tweaked and sent straight back
   * with the full editor: codecs, headers, history and collections included.
   *
   * Replaces whatever the editor held: the menu names a topic, and a draft
   * for a different topic under it would be the more surprising outcome.
   */
  export const openForTopic = (
    topic: string,
    prefill: { payload: string; retain: boolean }
  ) => {
    publishStore.setSource(null);
    publishStore.setPartial({
      topic,
      payload: prefill.payload,
      retain: prefill.retain,
      qos: 0,
      // setPartial only refreshes the editor for a non-empty payload; an
      // empty one (a branch node) must still clear the blank draft's text.
      forceEditorTextSetIncrement: $publishStore.forceEditorTextSetIncrement + 1,
    });
    open();
    page = "publish";
  };

  const backToLibrary = () => {
    page = "library";
  };

  const expandIntoNewMessage = () => {
    open();
    openNewMessage();
  };
</script>

<div
  class={twMerge(
    "size-full max-h-full",
    "bg-elevation-1 border-r-[1px] border-r-outline",
    "relative overflow-hidden flex flex-col"
  )}
>
  {#if !isOpen}
    <SidebarCollapsedRail
      {connection}
      expand={open}
      onNewMessage={expandIntoNewMessage}
      onSearch={openSearch}
    />
  {:else if page === "publish"}
    <PublishView
      {connection}
      {isPublishDisabled}
      {getTopicMatchesSubscription}
      {publishStore}
      {publishHistoryStore}
      {collectionsStore}
      onBack={backToLibrary}
    />
  {:else}
    <div class="size-full flex flex-col min-h-0">
      <SidebarTopBar {connection} collapseSidebar={close} onSearch={openSearch} />
      <ConnectionRow {connection} />
      <NewMessageRow onClick={() => openNewMessage()} />
      <div
        class="grow min-h-0 overflow-y-auto px-3 pb-3 flex flex-col gap-4"
        data-dnd-scroll
      >
        <CollectionsSection
          scope="global"
          {collectionsStore}
          onOpenMessage={openSavedMessage}
          onNewMessage={openNewMessage}
        />
        <CollectionsSection
          scope="connection"
          {collectionsStore}
          onOpenMessage={openSavedMessage}
          onNewMessage={openNewMessage}
        />
        <HistorySection
          {publishHistoryStore}
          {collectionsStore}
          onOpenEntry={openHistoryEntry}
        />
      </div>
    </div>
  {/if}
</div>

<SearchMessagesModal
  isOpen={isSearchOpen}
  {collectionsStore}
  {publishHistoryStore}
  onOpenMessage={openSavedMessage}
  onOpenEntry={openHistoryEntry}
/>
