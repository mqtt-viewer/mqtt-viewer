package models

import (
	"time"
)

type Global struct {
	ID                      uint  `json:"id" gorm:"primaryKey"`
	LocalPasswordsEncrypted *bool `json:"localPasswordsEncrypted"`
}

// AppSettings is a single-row table (id = 1) holding app-wide preferences for
// message retention. MemoryBudgetBytes bounds the in-RAM message history (the
// always-on leak guard); RecordingEnabled + DiskBudgetBytes control opt-in
// durable history on disk; HasSeenHistoryPrompt gates the first-run popup.
// LastSeenChangelogVersion records which version's "What's new" dialog the
// user has dismissed, so it shows once per version. LaunchCount counts app
// starts, used to gate one-time nudges past first run; HasSeenStarPrompt marks
// the GitHub star prompt as shown so it only ever appears once.
// TopicPanelDockMode and TopicPanelLastDockedSide hold the dockable
// selected-topic panel's global dock state ("right" | "bottom" | "window",
// and "right" | "bottom" for the side to return to when a pop-out window
// closes).
// IgnoredUpdateVersion records an update the user chose to skip, so the
// update dialog stops auto-opening for it.
type AppSettings struct {
	ID                       uint   `json:"id" gorm:"primaryKey"`
	MemoryBudgetBytes        int64  `json:"memoryBudgetBytes"`
	RecordingEnabled         bool   `json:"recordingEnabled"`
	DiskBudgetBytes          int64  `json:"diskBudgetBytes"`
	HasSeenHistoryPrompt     bool   `json:"hasSeenHistoryPrompt"`
	LastSeenChangelogVersion string `json:"lastSeenChangelogVersion" gorm:"not null;default:''"`
	LaunchCount              int64  `json:"launchCount" gorm:"not null;default:0"`
	HasSeenStarPrompt        bool   `json:"hasSeenStarPrompt" gorm:"not null;default:0"`
	TopicPanelDockMode       string `json:"topicPanelDockMode" gorm:"not null;default:'right'"`
	TopicPanelLastDockedSide string `json:"topicPanelLastDockedSide" gorm:"not null;default:'right'"`
	IgnoredUpdateVersion     string `json:"ignoredUpdateVersion" gorm:"not null;default:''"`
}

// ReceivedMessage is a durable record of a message received from the broker,
// written in batches only when recording is enabled. Mirrors the message shape
// of PublishHistory; payload is a blob to avoid UTF-8 inflation of raw bytes.
// id is autoincrement, so it doubles as a stable arrival-order cursor for
// keyset-paginated window lookups. The composite index serves per-topic paged
// lookups (connection_id, topic, id) and its leftmost prefix serves the
// per-connection cascade deletes.
type ReceivedMessage struct {
	ID           uint   `json:"id" gorm:"primaryKey;index:received_messages_conn_topic_id,priority:3"`
	ConnectionID uint   `json:"connectionId" gorm:"index:received_messages_conn_topic_id,priority:1"`
	Topic        string `json:"topic" gorm:"index:received_messages_conn_topic_id,priority:2"`
	QoS          uint   `json:"qos"`
	Retain       bool   `json:"retain"`
	Payload      []byte `json:"payload"`
	Encoding     string `json:"encoding"`
	Format       string `json:"format"`
	//JSON key-value properties stored as string
	UserProperties               *string `json:"userProperties"`
	HeaderContentType            *string `json:"headerContentType"`
	HeaderResponseTopic          *string `json:"headerResponseTopic"`
	HeaderCorrelationData        *string `json:"headerCorrelationData"`
	HeaderPayloadFormatIndicator *bool   `json:"headerPayloadFormatIndicator"`
	HeaderMessageExpiryInterval  *int32  `json:"headerMessageExpiryInterval"`
	HeaderTopicAlias             *int32  `json:"headerTopicAlias"`
	HeaderSubscriptionIdentifier *int32  `json:"headerSubscriptionIdentifier"`
	// What the decode middleware did to Payload before it was recorded: one
	// of the DecodeState* values. Nil on rows recorded before the column
	// existed, whose payload may be either form.
	DecodeState *string   `json:"decodeState"`
	ReceivedAt  time.Time `json:"receivedAt"`
}

// ReceivedMessage.DecodeState values.
const (
	// DecodeStateDecoded: Payload is the decoded JSON, not the wire bytes.
	DecodeStateDecoded = "decoded"
	// DecodeStateFailed: a payload that did not decode as its Sparkplug B or
	// bound message type; raw bytes.
	DecodeStateFailed = "failed"
	// DecodeStateRaw: no decode ran, or none applied; raw bytes.
	DecodeStateRaw = "raw"
)

type Connection struct {
	ID                   uint           `json:"id" gorm:"primaryKey"`
	CreatedAt            time.Time      `json:"createdAt"`
	UpdatedAt            time.Time      `json:"updatedAt"`
	Name                 string         `json:"name"`
	MqttVersion          string         `json:"mqttVersion"`
	HasCustomClientId    *bool          `json:"hasCustomClientId"`
	ClientId             *string        `json:"clientId"`
	Protocol             string         `json:"protocol"`
	Host                 string         `json:"host"`
	Port                 int            `json:"port"`
	WebsocketPath        string         `json:"websocketPath"`
	Username             *string        `json:"username"`
	Password             *string        `json:"password"`
	IsProtoEnabled       *bool          `json:"isProtoEnabled"`
	ProtoRegDir          *string        `json:"protoRegDir"`
	IsCertsEnabled       *bool          `json:"isCertsEnabled"`
	SkipCertVerification *bool          `json:"skipCertVerification"`
	CertCa               *string        `json:"certCa"`
	CertClient           *string        `json:"certClient"`
	CertClientKey        *string        `json:"certClientKey"`
	Subscriptions        []Subscription `json:"subscriptions"`
	LastConnectedAt      *time.Time     `json:"lastConnectedAt"`
	CustomIconSeed       *string        `json:"customIconSeed"`
	// Home-screen folder this connection sits in; nil means ungrouped. Only
	// SetConnectionGroup writes it (UpdateConnection omits it).
	GroupID *uint `json:"groupId" gorm:"index:connections_group_id"`
	// Opt-in verbose MQTT-library debug logging for this connection's client
	// logs. false = only always-on lifecycle/error lines are captured.
	// Non-pointer so GORM never inserts NULL into the NOT NULL column.
	DebugLoggingEnabled bool             `json:"debugLoggingEnabled" gorm:"not null;default:0"`
	FilterHistories     []FilterHistory  `json:"filterHistories"`
	PublishHistories    []PublishHistory `json:"publishHistories"`
	// Declared only so the schema keeps the foreign keys added during the DB
	// hardening review. Never preloaded (received history can be huge) and kept
	// out of JSON/bindings; ConnectionID on the child is the source of truth.
	Collections      []Collection      `json:"-"`
	ReceivedMessages []ReceivedMessage `json:"-"`
	// Declared only for the ON DELETE CASCADE foreign key; fetched via
	// GetSysMetricMappingsByConnectionId, never preloaded.
	SysMetricMappings []SysMetricMapping `json:"-" gorm:"constraint:OnDelete:CASCADE"`
	// Declared only for the ON DELETE CASCADE foreign key; fetched via
	// GetProtoBindingRulesByConnectionId, never preloaded.
	ProtoBindingRules []ProtoBindingRule `json:"-" gorm:"constraint:OnDelete:CASCADE"`
}

type FilterHistory struct {
	ID           uint      `json:"id" gorm:"primaryKey"`
	ConnectionID uint      `json:"connectionId" gorm:"index:conn;index:conn_filter"`
	Text         string    `json:"text" gorm:"index:conn_filter"`
	LastUsed     time.Time `json:"lastUsed"`
}

type PublishHistory struct {
	ID           uint   `json:"id" gorm:"primaryKey"`
	ConnectionID uint   `json:"connectionId" gorm:"index:publish_history_connid"`
	Topic        string `json:"topic"`
	QoS          uint   `json:"qos"`
	Retain       bool   `json:"retain"`
	Payload      string `json:"payload"`
	Encoding     string `json:"encoding"`
	Format       string `json:"format"`
	//JSON key-value properties stored as string
	UserProperties               *string   `json:"userProperties"`
	HeaderContentType            *string   `json:"headerContentType"`
	HeaderResponseTopic          *string   `json:"headerResponseTopic"`
	HeaderCorrelationData        *string   `json:"headerCorrelationData"`
	HeaderPayloadFormatIndicator *bool     `json:"headerPayloadFormatIndicator"`
	HeaderMessageExpiryInterval  *int32    `json:"headerMessageExpiryInterval"`
	HeaderTopicAlias             *int32    `json:"headerTopicAlias"`
	HeaderSubscriptionIdentifier *int32    `json:"headerSubscriptionIdentifier"`
	PublishedAt                  time.Time `json:"publishedAt"`
	// nil = auto (matcher decides), "" = raw (no protobuf), "<name>" = forced
	// message type. Persisted so replaying history honours the original choice.
	ProtoOverride *string `json:"protoOverride"`
}

type Collection struct {
	ID uint `json:"id" gorm:"primaryKey"`
	// nil = global collection, available on all connections
	ConnectionID *uint  `json:"connectionId" gorm:"index:collections_connid"`
	Name         string `json:"name"`
	// order within its scope: the global list, or this connection's list
	Position  int                 `json:"position"`
	CreatedAt time.Time           `json:"createdAt"`
	UpdatedAt time.Time           `json:"updatedAt"`
	Messages  []CollectionMessage `json:"messages"`
}

type CollectionMessage struct {
	ID           uint   `json:"id" gorm:"primaryKey"`
	CollectionID uint   `json:"collectionId" gorm:"index:collection_messages_collid"`
	Name         string `json:"name"`
	// order within its collection
	Position int    `json:"position"`
	Topic    string `json:"topic"`
	QoS      uint   `json:"qos"`
	Retain   bool   `json:"retain"`
	Payload  string `json:"payload"`
	Encoding string `json:"encoding"`
	Format   string `json:"format"`
	//JSON key-value properties stored as string
	UserProperties               *string   `json:"userProperties"`
	HeaderContentType            *string   `json:"headerContentType"`
	HeaderResponseTopic          *string   `json:"headerResponseTopic"`
	HeaderCorrelationData        *string   `json:"headerCorrelationData"`
	HeaderPayloadFormatIndicator *bool     `json:"headerPayloadFormatIndicator"`
	HeaderMessageExpiryInterval  *int32    `json:"headerMessageExpiryInterval"`
	HeaderTopicAlias             *int32    `json:"headerTopicAlias"`
	HeaderSubscriptionIdentifier *int32    `json:"headerSubscriptionIdentifier"`
	CreatedAt                    time.Time `json:"createdAt"`
	UpdatedAt                    time.Time `json:"updatedAt"`
	// nil = auto (matcher decides), "" = raw (no protobuf), "<name>" = forced
	// message type. Persisted so replaying a saved message honours the
	// original choice.
	ProtoOverride *string `json:"protoOverride"`
}

type Tab struct {
	ID           uint       `json:"id" gorm:"primaryKey"`
	TabIndex     uint       `json:"tabIndex"`
	ConnectionID uint       `json:"connectionId"`
	Connection   Connection `json:"connection"`
}

type Subscription struct {
	ID           uint      `json:"id" gorm:"primaryKey"`
	CreatedAt    time.Time `json:"createdAt"`
	UpdatedAt    time.Time `json:"updatedAt"`
	ConnectionID uint      `json:"connectionId"`
	QoS          *uint     `json:"qos"`
	Topic        string    `json:"topic"`
}

// SysMetricMapping is a per-connection broker-status tile mapping: either an
// override redirecting a builtin metric tile to a user-chosen topic
// (MetricKey set) or a fully custom tile (MetricKey empty).
type SysMetricMapping struct {
	ID           uint      `json:"id" gorm:"primaryKey"`
	CreatedAt    time.Time `json:"createdAt"`
	UpdatedAt    time.Time `json:"updatedAt"`
	ConnectionID uint      `json:"connectionId" gorm:"index:sys_metric_mappings_connid"`
	// builtin tile id to override, or "" = custom tile
	MetricKey string `json:"metricKey"`
	// display label (custom tiles)
	Label string `json:"label"`
	// exact topic to read (any topic, not only $SYS)
	Topic string `json:"topic"`
	// optional dotted JSON path into the payload
	PayloadPath string `json:"payloadPath"`
	// optional display suffix
	Unit      string `json:"unit"`
	SortOrder int    `json:"sortOrder"`
}

// ProtoBindingRule is a per-connection rule mapping a topic filter to a
// protobuf message type name. The matcher (backend/topic-matching) resolves
// the most specific rule for a given topic; SortOrder breaks ties among
// equally specific rules.
type ProtoBindingRule struct {
	ID           uint      `json:"id" gorm:"primaryKey"`
	CreatedAt    time.Time `json:"createdAt"`
	UpdatedAt    time.Time `json:"updatedAt"`
	ConnectionID uint      `json:"connectionId" gorm:"index:proto_binding_rules_connid"`
	TopicFilter  string    `json:"topicFilter"`
	MessageType  string    `json:"messageType"`
	SortOrder    int       `json:"sortOrder"`
}

type PanelSize struct {
	ID     string `json:"id" gorm:"primaryKey"`
	Size   uint   `json:"size"`
	IsOpen bool   `json:"isOpen"`
}

type SortState struct {
	ID            string `json:"id" gorm:"primaryKey"`
	SortCriteria  string `json:"sortCriteria"`
	SortDirection string `json:"sortDirection"`
}

// ChartWindow persists the chart time-window selection per connection. ID is
// the connection id (string). WindowSeconds is the selected window in seconds;
// 0 means "All history". A custom interval is stored as its resolved seconds.
type ChartWindow struct {
	ID            string `json:"id" gorm:"primaryKey"`
	WindowSeconds int64  `json:"windowSeconds"`
}

// PinnedTopic is a topic the user has pinned to the top of a connection's
// topic tree. Position holds the pin order (newest last); the unique index
// keeps a topic from being pinned twice for the same connection.
type PinnedTopic struct {
	ID           uint   `json:"id" gorm:"primaryKey;autoIncrement"`
	ConnectionID uint   `json:"connectionId" gorm:"index:pinned_topics_connid;uniqueIndex:pinned_topics_conn_topic,priority:1"`
	Topic        string `json:"topic" gorm:"uniqueIndex:pinned_topics_conn_topic,priority:2"`
	Position     int    `json:"position"`
}

// CollectionCollapsedState remembers whether a sidebar collection folder is
// collapsed. Keyed by collection id; a missing row means expanded.
type CollectionCollapsedState struct {
	ID        uint `json:"id" gorm:"primaryKey"`
	Collapsed bool `json:"collapsed"`
}

// ConnectionGroup is a user-made folder on the Home screen. Connections
// point at it through Connection.GroupID; nil means ungrouped.
type ConnectionGroup struct {
	ID        uint      `json:"id" gorm:"primaryKey"`
	Name      string    `json:"name" gorm:"not null"`
	Collapsed bool      `json:"collapsed" gorm:"not null;default:0"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type Migration struct {
	ID                uint      `json:"id" gorm:"primaryKey"`
	MigrationFileName string    `json:"migrationFileName"`
	CreatedAt         time.Time `json:"createdAt"`
}
