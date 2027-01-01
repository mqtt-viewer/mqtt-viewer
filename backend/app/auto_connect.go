package app

import (
	"errors"
	"log/slog"
	"os"
	"strings"
	"time"
)

// autoConnectEnvVar turns on connect-on-start. It exists for the server build
// (Docker), where a restart leaves every saved broker disconnected until
// somebody opens the UI and clicks Connect: Startup builds the connection
// objects but never connects them, because the desktop app has always
// connected on demand. Unset (the default) keeps that behaviour.
const autoConnectEnvVar = "MQTT_VIEWER_AUTO_CONNECT"

// Retry budget for one connection. A broker that is not up yet when the
// container starts (a compose stack coming up, or a backup restarting
// Mosquitto) fails the first attempt, so retry for about a minute before
// giving up and leaving the connection to the UI.
const (
	autoConnectAttempts   = 10
	autoConnectRetryDelay = 6 * time.Second
)

var errAutoConnectShuttingDown = errors.New("application is shutting down")

// autoConnectEnabled reports whether the operator asked for connect-on-start.
func autoConnectEnabled() bool {
	switch strings.ToLower(strings.TrimSpace(os.Getenv(autoConnectEnvVar))) {
	case "1", "true", "yes", "on":
		return true
	default:
		return false
	}
}

// connectSavedConnections starts one background attempt per saved connection
// when auto-connect is enabled. Called from Startup after the connection
// objects and the recording worker exist, so anything received from the first
// message on is recorded and bounded by the memory limit.
func (a *App) connectSavedConnections() {
	if !autoConnectEnabled() || a.Mode == AppModes.Test {
		return
	}

	ids := make([]uint, 0, a.appConnectionCount())
	for id := range a.appConnectionsSnapshot() {
		ids = append(ids, id)
	}
	if len(ids) == 0 {
		return
	}

	slog.Info("auto-connect enabled, connecting saved connections", "count", len(ids))
	for _, id := range ids {
		go func(connID uint) {
			connect := func(id uint) error {
				if a.shuttingDown.Load() {
					return errAutoConnectShuttingDown
				}
				return a.ConnectMqtt(id)
			}
			connectWithRetries(connID, connect, autoConnectAttempts, autoConnectRetryDelay, time.Sleep)
		}(id)
	}
}

// connectWithRetries calls connect for one connection until it succeeds or the
// attempts run out. attempts and sleep are parameters so tests can drive it
// without a broker or a real wait.
func connectWithRetries(connID uint, connect func(uint) error, attempts int, delay time.Duration, sleep func(time.Duration)) {
	if attempts < 1 {
		attempts = 1
	}
	for attempt := 1; attempt <= attempts; attempt++ {
		err := connect(connID)
		if err == nil {
			slog.Info("auto-connect succeeded", "connection_id", connID, "attempt", attempt)
			return
		}
		if errors.Is(err, errAutoConnectShuttingDown) {
			slog.Info("auto-connect stopped, application is shutting down", "connection_id", connID)
			return
		}
		if attempt == attempts {
			slog.Error("auto-connect gave up", "connection_id", connID, "attempts", attempts, "error", err)
			return
		}
		slog.Warn("auto-connect attempt failed, retrying", "connection_id", connID, "attempt", attempt, "error", err)
		sleep(delay)
	}
}
