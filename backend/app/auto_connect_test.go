package app

import (
	"errors"
	"testing"
	"time"
)

func TestAutoConnectEnabledParsesEnv(t *testing.T) {
	cases := map[string]bool{
		"":      false,
		"0":     false,
		"false": false,
		"no":    false,
		"off":   false,
		"1":     true,
		"true":  true,
		"TRUE":  true,
		" yes ": true,
		"On":    true,
	}
	for value, want := range cases {
		t.Setenv(autoConnectEnvVar, value)
		if got := autoConnectEnabled(); got != want {
			t.Errorf("autoConnectEnabled(%q) = %v, want %v", value, got, want)
		}
	}
}

func TestConnectWithRetriesSucceedsAfterFailures(t *testing.T) {
	calls := 0
	var sleeps []time.Duration
	connect := func(uint) error {
		calls++
		if calls < 3 {
			return errors.New("broker not ready")
		}
		return nil
	}
	sleep := func(d time.Duration) { sleeps = append(sleeps, d) }

	connectWithRetries(7, connect, 5, 2*time.Second, sleep)

	if calls != 3 {
		t.Fatalf("connect called %d times, want 3", calls)
	}
	if len(sleeps) != 2 {
		t.Fatalf("slept %d times, want 2 (one per failure)", len(sleeps))
	}
	for _, d := range sleeps {
		if d != 2*time.Second {
			t.Errorf("slept %v, want 2s", d)
		}
	}
}

func TestConnectWithRetriesGivesUpAfterAttempts(t *testing.T) {
	calls := 0
	connect := func(uint) error {
		calls++
		return errors.New("unreachable")
	}
	sleep := func(time.Duration) {}

	connectWithRetries(3, connect, 4, time.Second, sleep)

	if calls != 4 {
		t.Fatalf("connect called %d times, want 4", calls)
	}
}

func TestConnectWithRetriesStopsOnShutdown(t *testing.T) {
	calls := 0
	connect := func(uint) error {
		calls++
		return errAutoConnectShuttingDown
	}
	sleep := func(time.Duration) {
		t.Fatal("must not sleep after the app starts shutting down")
	}

	connectWithRetries(1, connect, 10, time.Second, sleep)

	if calls != 1 {
		t.Fatalf("connect called %d times, want 1", calls)
	}
}

// TestConnectSavedConnectionsOffByDefault: with the env var unset, startup
// leaves every connection disconnected, as the desktop app and the server
// build have always behaved.
func TestConnectSavedConnectionsOffByDefault(t *testing.T) {
	t.Setenv(autoConnectEnvVar, "")

	app := getSeededTestApp(t)
	app.connectSavedConnections()

	for id, conn := range app.GetAllConnections().Connections {
		if conn.IsConnected {
			t.Errorf("connection %d connected without %s set", id, autoConnectEnvVar)
		}
	}
}
