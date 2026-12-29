import { useState, useEffect, useCallback, useRef } from "react";
import { Row, Col, Card, Button, Form, Spinner, Badge, Nav, Alert, Table } from "react-bootstrap";
import GameBadge from "../../shared/GameBadge";
import styles from "./ChorleyConsole.module.css";

const CHORLEY_API = process.env.REACT_APP_BOT_SERVER_URL || 'http://localhost:3001';
const API_BASE = process.env.REACT_APP_AMS2API;
const BOT_TOKEN = process.env.REACT_APP_BOT_SERVER_TOKEN || '';
const raceKey = (race) => `${race.game || 'AMS2'}-${race.id}`;

const getHeaders = (includeContentType = false) => {
  const headers = { 'X-API-KEY': BOT_TOKEN };
  if (includeContentType) headers['Content-Type'] = 'application/json';
  return headers;
};

const ChorleyConsole = ({ recentRaces = [], racesLoading = false, racesError = null, onRefreshRaces }) => {
  const [activeTab, setActiveTab] = useState('status');
  
  // Status state
  const [status, setStatus] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState(null);
  
  // Chat state
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef(null);
  
  // Logs state
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const logsEndRef = useRef(null);
  
  // Broadcast state
  const [selectedRace, setSelectedRace] = useState(null);
  const [withLeague, setWithLeague] = useState(true);
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastResult, setBroadcastResult] = useState(null);
  const [selectedPreviewNightId, setSelectedPreviewNightId] = useState('');
  const [previewGenerating, setPreviewGenerating] = useState(false);
  const [previewResult, setPreviewResult] = useState(null);
  const [previewFeedback, setPreviewFeedback] = useState('');
  const [forcePreviewRegeneration, setForcePreviewRegeneration] = useState(false);
  const [editorialFeedback, setEditorialFeedback] = useState({});

  const [raceNights, setRaceNights] = useState([]);
  const [raceNightsLoading, setRaceNightsLoading] = useState(false);
  const [dirtyDraftBodies, setDirtyDraftBodies] = useState({});
  const [editorialError, setEditorialError] = useState(null);
  const [driverIdentities, setDriverIdentities] = useState([]);
  const [driversLoading, setDriversLoading] = useState(false);
  const [newDriverName, setNewDriverName] = useState('');
  const [aliasDrafts, setAliasDrafts] = useState({});

  // Fetch status
  const fetchStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const response = await fetch(`${CHORLEY_API}/status`, { headers: getHeaders() });
      if (!response.ok) throw new Error('Failed to fetch status');
      const data = await response.json();
      setStatus(data);
    } catch (err) {
      setStatusError(err.message);
      setStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  // Fetch logs
  const fetchLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const response = await fetch(`${CHORLEY_API}/console/logs`, { headers: getHeaders() });
      if (!response.ok) throw new Error('Failed to fetch logs');
      const data = await response.json();
      setLogs(data.logs || []);
    } catch (err) {
      console.error('Failed to fetch logs:', err);
    } finally {
      setLogsLoading(false);
    }
  }, []);

  // Initial fetch
  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // Fetch logs when tab changes to logs
  useEffect(() => {
    if (activeTab === 'logs') {
      fetchLogs();
    }
  }, [activeTab, fetchLogs]);

  // Auto-refresh status every 30 seconds
  useEffect(() => {
    if (activeTab === 'status') {
      const interval = setInterval(fetchStatus, 30000);
      return () => clearInterval(interval);
    }
  }, [activeTab, fetchStatus]);

  // Scroll to bottom of messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Scroll to bottom of logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Send chat message
  const handleSendMessage = useCallback(async (e) => {
    e.preventDefault();
    if (!inputMessage.trim() || isSending) return;

    const userMessage = inputMessage.trim();
    setInputMessage('');
    setIsSending(true);

    // Add user message to chat
    setMessages(prev => [...prev, { role: 'user', content: userMessage, timestamp: new Date() }]);

    try {
      const response = await fetch(`${CHORLEY_API}/console/chat`, {
        method: 'POST',
        headers: getHeaders(true),
        body: JSON.stringify({ message: userMessage, username: 'Admin' })
      });

      if (!response.ok) throw new Error('Failed to send message');
      
      const data = await response.json();
      
      // Add Chorley's response
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: data.response, 
        timestamp: new Date(),
        functionsCalled: data.functionsCalled || []
      }]);
    } catch (err) {
      setMessages(prev => [...prev, { 
        role: 'error', 
        content: `Error: ${err.message}`, 
        timestamp: new Date() 
      }]);
    } finally {
      setIsSending(false);
    }
  }, [inputMessage, isSending]);

  // Reset conversation
  const handleResetConversation = useCallback(async () => {
    try {
      await fetch(`${CHORLEY_API}/console/reset`, { method: 'POST', headers: getHeaders() });
      setMessages([]);
    } catch (err) {
      console.error('Failed to reset conversation:', err);
    }
  }, []);

  // Test model health
  const handleTestModel = useCallback(async () => {
    setStatusLoading(true);
    try {
      const response = await fetch(`${CHORLEY_API}/status/test-model`, { method: 'POST', headers: getHeaders() });
      const data = await response.json();
      setStatus(prev => ({ ...prev, modelTest: data }));
    } catch (err) {
      setStatusError('Model test failed: ' + err.message);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  // Handle race selection for broadcast
  const handleSelectRace = useCallback((race) => {
    setSelectedRace(race);
    setWithLeague(race.league_id !== null);
    setBroadcastResult(null);
  }, []);

  // Broadcast race summary
  const handleBroadcast = useCallback(async () => {
    if (!selectedRace) return;
    
    setBroadcasting(true);
    setBroadcastResult(null);
    
    try {
      const params = new URLSearchParams();
      if (withLeague) params.set('with-league', 'true');
      const game = selectedRace.game || 'AMS2';
      const url = `${CHORLEY_API}/racesummary/${game}/${selectedRace.id}/?${params.toString()}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: getHeaders()
      });
      
      if (!response.ok) {
        throw new Error(`Failed to broadcast: ${response.status}`);
      }
      
      setBroadcastResult({ success: true, message: 'Race summary sent to Discord!' });
    } catch (err) {
      setBroadcastResult({ success: false, message: err.message });
    } finally {
      setBroadcasting(false);
    }
  }, [selectedRace, withLeague]);

  const adminHeaders = useCallback((json = false) => ({
    'X-Admin-Key': sessionStorage.getItem('adminKey') || '',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  }), []);

  const fetchRaceNights = useCallback(async () => {
    setRaceNightsLoading(true);
    setEditorialError(null);
    try {
      const response = await fetch(`${API_BASE}/api/chorley/admin/race-nights/`, { headers: adminHeaders() });
      if (!response.ok) throw new Error(`Failed to load Chorley drafts: ${response.status}`);
      const fetchedNights = (await response.json()).race_nights || [];
      setRaceNights(fetchedNights.map((night) => ({
        ...night,
        preview: dirtyDraftBodies[`${night.id}-preview`] == null
          ? night.preview
          : { ...night.preview, body: dirtyDraftBodies[`${night.id}-preview`] },
        recap: dirtyDraftBodies[`${night.id}-recap`] == null
          ? night.recap
          : { ...night.recap, body: dirtyDraftBodies[`${night.id}-recap`] },
      })));
    } catch (err) {
      setEditorialError(err.message);
    } finally {
      setRaceNightsLoading(false);
    }
  }, [adminHeaders, dirtyDraftBodies]);

  const fetchDrivers = useCallback(async () => {
    setDriversLoading(true);
    setEditorialError(null);
    try {
      const response = await fetch(`${API_BASE}/api/chorley/admin/drivers/`, { headers: adminHeaders() });
      if (!response.ok) throw new Error(`Failed to load driver identities: ${response.status}`);
      setDriverIdentities((await response.json()).drivers || []);
    } catch (err) {
      setEditorialError(err.message);
    } finally {
      setDriversLoading(false);
    }
  }, [adminHeaders]);

  useEffect(() => {
    if (activeTab === 'editorial' || activeTab === 'broadcast') fetchRaceNights();
    if (activeTab === 'drivers') fetchDrivers();
  }, [activeTab, fetchRaceNights, fetchDrivers]);

  const draftKey = (nightId, kind) => `${nightId}-${kind}`;
  const displayedDraftBody = (night, kind) => dirtyDraftBodies[draftKey(night.id, kind)] ?? night[kind].body ?? '';

  const updateDraftBody = (nightId, kind, body) => {
    const key = draftKey(nightId, kind);
    setDirtyDraftBodies((drafts) => ({ ...drafts, [key]: body }));
  };

  const saveEditorialDraft = async (night, kind) => {
    const key = draftKey(night.id, kind);
    const body = displayedDraftBody(night, kind);
    const response = await fetch(`${API_BASE}/api/chorley/race-nights/${night.id}/draft/`, {
      method: 'POST',
      headers: adminHeaders(true),
      body: JSON.stringify({
        kind,
        body,
        predictions: night[kind].predictions || [],
        story_focus: night[kind].story_focus || '',
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Failed to save ${kind}: ${response.status}`);

    const savedNight = data.race_night;
    const savedDraft = {
      ...night[kind],
      ...savedNight?.[kind],
      body: savedNight?.[kind]?.body ?? body,
      revision: data.revision ?? savedNight?.[kind]?.revision ?? night[kind].revision,
    };
    setRaceNights((nights) => nights.map((currentNight) => currentNight.id !== night.id
      ? currentNight
      : savedNight
        ? { ...savedNight, [kind]: savedDraft }
        : { ...currentNight, [kind]: savedDraft }));
    setDirtyDraftBodies((drafts) => {
      if (drafts[key] !== body) return drafts;
      const nextDrafts = { ...drafts };
      delete nextDrafts[key];
      return nextDrafts;
    });
    return { draft: savedDraft, raceNight: savedNight };
  };

  const generateEditorialDraft = async (night, kind, feedback = '', force = false) => {
    const response = await fetch(`${CHORLEY_API}/editorial/race-night/${night.id}/?kind=${kind}`, {
      method: 'POST',
      headers: getHeaders(true),
      body: JSON.stringify({ feedback, force }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Failed to generate ${kind}: ${response.status}`);
    await fetchRaceNights();
    return data;
  };

  const generatePreviewNow = async () => {
    if (!selectedPreviewNightId) return;
    setPreviewGenerating(true);
    setPreviewResult(null);
    try {
      const selected = raceNights.find((night) => String(night.id) === selectedPreviewNightId);
      await generateEditorialDraft(selected, 'preview', previewFeedback, forcePreviewRegeneration);
      setPreviewResult({ success: true, message: 'Preview draft refined and sent to the approval channel.' });
    } catch (error) {
      setPreviewResult({ success: false, message: error.message });
    } finally {
      setPreviewGenerating(false);
    }
  };

  const decideEditorialDraft = async (night, kind, action) => {
    const saved = action === 'approve' ? await saveEditorialDraft(night, kind) : null;
    const draftRevision = saved?.draft?.draft_revision
      ?? saved?.draft?.revision
      ?? night[kind].draft_revision
      ?? night[kind].revision;
    if (action === 'approve' && draftRevision == null) {
      throw new Error(`Cannot approve ${kind}: the saved draft did not include a revision`);
    }

    const response = await fetch(`${API_BASE}/api/chorley/race-nights/${night.id}/decision/`, {
      method: 'POST',
      headers: adminHeaders(true),
      body: JSON.stringify({ kind, action, ...(action === 'approve' ? { draft_revision: draftRevision } : {}) }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Failed to ${action} ${kind}: ${response.status}`);
    if (action === 'approve') {
      try {
        const syncResponse = await fetch(`${CHORLEY_API}/editorial/race-night/${night.id}/sync?kind=${kind}`, {
          method: 'POST',
          headers: getHeaders(true),
          body: JSON.stringify({ kind }),
        });
        if (!syncResponse.ok) {
          const syncData = await syncResponse.json().catch(() => ({}));
          console.warn('Web approval saved, but Discord sync failed:', syncData.error || syncResponse.status);
        }
      } catch (syncError) {
        console.warn('Web approval saved, but Chorley is unavailable for Discord sync:', syncError);
      }
    }
    await fetchRaceNights();
  };

  const createDriverIdentity = async (event) => {
    event.preventDefault();
    if (!newDriverName.trim()) return;
    const response = await fetch(`${API_BASE}/api/chorley/admin/drivers/`, {
      method: 'POST',
      headers: adminHeaders(true),
      body: JSON.stringify({ canonical_name: newDriverName.trim(), display_name: newDriverName.trim() }),
    });
    if (!response.ok) throw new Error(`Failed to create driver: ${response.status}`);
    setNewDriverName('');
    await fetchDrivers();
  };

  const addDriverAlias = async (driverId) => {
    const draft = aliasDrafts[driverId];
    if (!draft?.source || (!draft.alias && !draft.external_id)) return;
    const response = await fetch(`${API_BASE}/api/chorley/admin/drivers/${driverId}/aliases/`, {
      method: 'POST',
      headers: adminHeaders(true),
      body: JSON.stringify({ ...draft, verified: true }),
    });
    if (!response.ok) throw new Error(`Failed to add alias: ${response.status}`);
    setAliasDrafts((current) => ({ ...current, [driverId]: { source: 'DISCORD', alias: '', external_id: '' } }));
    await fetchDrivers();
  };

  // Format uptime
  const formatUptime = (seconds) => {
    if (!seconds) return 'Unknown';
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (days > 0) return `${days}d ${hours}h ${mins}m`;
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
  };

  // Format timestamp
  const formatTime = (date) => {
    return new Date(date).toLocaleTimeString('en-US', { 
      hour: '2-digit', 
      minute: '2-digit',
      second: '2-digit'
    });
  };
  const selectedPreviewNight = raceNights.find((night) => String(night.id) === selectedPreviewNightId);

  return (
    <div className={styles.console}>
      {/* Sub-navigation */}
      <Nav variant="pills" className={styles.subNav}>
        <Nav.Item>
          <Nav.Link 
            active={activeTab === 'status'} 
            onClick={() => setActiveTab('status')}
            className={styles.subNavLink}
          >
            📊 Status
          </Nav.Link>
        </Nav.Item>
        <Nav.Item>
          <Nav.Link 
            active={activeTab === 'broadcast'} 
            onClick={() => setActiveTab('broadcast')}
            className={styles.subNavLink}
          >
            📡 Broadcast
          </Nav.Link>
        </Nav.Item>
        <Nav.Item>
          <Nav.Link
            active={activeTab === 'editorial'}
            onClick={() => setActiveTab('editorial')}
            className={styles.subNavLink}
          >
            📝 Stories
          </Nav.Link>
        </Nav.Item>
        <Nav.Item>
          <Nav.Link
            active={activeTab === 'drivers'}
            onClick={() => setActiveTab('drivers')}
            className={styles.subNavLink}
          >
            🪪 Drivers
          </Nav.Link>
        </Nav.Item>
        <Nav.Item>
          <Nav.Link 
            active={activeTab === 'chat'} 
            onClick={() => setActiveTab('chat')}
            className={styles.subNavLink}
          >
            💬 Chat
          </Nav.Link>
        </Nav.Item>
        <Nav.Item>
          <Nav.Link 
            active={activeTab === 'logs'} 
            onClick={() => setActiveTab('logs')}
            className={styles.subNavLink}
          >
            📜 Logs
          </Nav.Link>
        </Nav.Item>
      </Nav>

      {/* Status Tab */}
      {activeTab === 'status' && (
        <div className={styles.statusPanel}>
          <Row>
            <Col md={6} lg={4}>
              <Card className={styles.statusCard}>
                <Card.Body>
                  <div className={styles.statusHeader}>
                    <span>Bot Status</span>
                    <Button variant="link" size="sm" onClick={fetchStatus} disabled={statusLoading}>
                      {statusLoading ? <Spinner size="sm" /> : '🔄'}
                    </Button>
                  </div>
                  {statusError ? (
                    <div className={styles.statusOffline}>
                      <span className={styles.statusDot + ' ' + styles.offline}></span>
                      <span>Offline</span>
                    </div>
                  ) : status ? (
                    <div className={styles.statusOnline}>
                      <span className={styles.statusDot + ' ' + styles.online}></span>
                      <span>Online</span>
                    </div>
                  ) : (
                    <Spinner size="sm" />
                  )}
                </Card.Body>
              </Card>
            </Col>

            <Col md={6} lg={4}>
              <Card className={styles.statusCard}>
                <Card.Body>
                  <div className={styles.statusHeader}>
                    <span>Uptime</span>
                  </div>
                  <div className={styles.statusValue}>
                    {status?.uptime ? formatUptime(status.uptime) : '—'}
                  </div>
                </Card.Body>
              </Card>
            </Col>

            <Col md={6} lg={4}>
              <Card className={styles.statusCard}>
                <Card.Body>
                  <div className={styles.statusHeader}>
                    <span>Environment</span>
                  </div>
                  <div className={styles.statusValue}>
                    <Badge bg={status?.environment === 'production' ? 'success' : 'warning'}>
                      {status?.environment || '—'}
                    </Badge>
                  </div>
                </Card.Body>
              </Card>
            </Col>

            <Col md={6} lg={4}>
              <Card className={styles.statusCard}>
                <Card.Body>
                  <div className={styles.statusHeader}>
                    <span>Gemini Model</span>
                  </div>
                  <div className={styles.statusValue}>
                    {status?.model || '—'}
                  </div>
                </Card.Body>
              </Card>
            </Col>

            <Col md={6} lg={4}>
              <Card className={styles.statusCard}>
                <Card.Body>
                  <div className={styles.statusHeader}>
                    <span>Discord Connected</span>
                  </div>
                  <div className={styles.statusValue}>
                    {status?.discordConnected ? (
                      <Badge bg="success">Connected</Badge>
                    ) : (
                      <Badge bg="danger">Disconnected</Badge>
                    )}
                  </div>
                </Card.Body>
              </Card>
            </Col>

            <Col md={6} lg={4}>
              <Card className={styles.statusCard}>
                <Card.Body>
                  <div className={styles.statusHeader}>
                    <span>Model Health</span>
                  </div>
                  <div className={styles.statusValue}>
                    <Button 
                      variant="outline-primary" 
                      size="sm" 
                      onClick={handleTestModel}
                      disabled={statusLoading}
                    >
                      Test Model
                    </Button>
                    {status?.modelTest && (
                      <Badge bg={status.modelTest.success ? 'success' : 'danger'} className="ms-2">
                        {status.modelTest.success ? 'OK' : 'Failed'}
                      </Badge>
                    )}
                  </div>
                </Card.Body>
              </Card>
            </Col>
          </Row>

          {status?.lastError && (
            <Card className={`${styles.statusCard} ${styles.errorCard} mt-3`}>
              <Card.Body>
                <div className={styles.statusHeader}>
                  <span>⚠️ Last Error</span>
                </div>
                <div className={styles.errorMessage}>
                  <small>{status.lastError.message}</small>
                  <br />
                  <small className="text-muted">{new Date(status.lastError.timestamp).toLocaleString()}</small>
                </div>
              </Card.Body>
            </Card>
          )}
        </div>
      )}

      {activeTab === 'editorial' && (
        <div className={styles.editorialPanel}>
          <Card className={styles.broadcastCard}>
            <Card.Header className={styles.broadcastCardHeader}>
              <span>Race-night previews and recaps</span>
              <Button variant="outline-primary" size="sm" onClick={fetchRaceNights} disabled={raceNightsLoading}>
                {raceNightsLoading ? <Spinner size="sm" /> : 'Refresh'}
              </Button>
            </Card.Header>
            <Card.Body>
              {editorialError && <Alert variant="danger">{editorialError}</Alert>}
              {raceNightsLoading ? (
                <div className={styles.loadingContainer}><Spinner /><span>Loading race nights...</span></div>
              ) : raceNights.length === 0 ? (
                <p className="text-muted mb-0">No upcoming or recent scheduled race nights.</p>
              ) : raceNights.map((night) => (
                <Card key={night.id} className={styles.storyCard}>
                  <Card.Header className={styles.storyHeader}>
                    <div>
                      <strong>{night.league.name}</strong>
                      <div className="text-muted small">
                        {night.event_date} · {night.rounds.length} round{night.rounds.length === 1 ? '' : 's'}
                      </div>
                    </div>
                    <Badge bg={night.league.game === 'AC' ? 'danger' : 'secondary'}>{night.league.game}</Badge>
                  </Card.Header>
                  <Card.Body>
                    <div className={styles.roundList}>
                      {night.rounds.map((round, index) => (
                        <span key={round.id} className={styles.roundItem}>
                          R{index + 1}: {round.track_name || `Track ${round.track_id}`} {round.race_type ? `(${round.race_type})` : ''}
                        </span>
                      ))}
                    </div>
                    {['preview', 'recap'].map((kind) => (
                      <div key={kind} className={styles.storyDraft}>
                        <div className={styles.storyDraftHeader}>
                          <strong>{kind === 'preview' ? 'Preview' : 'Recap'}</strong>
                          <Badge bg={night[kind].status === 'sent' ? 'success' : night[kind].status === 'awaiting_approval' ? 'warning' : 'secondary'}>
                            {night[kind].status.replaceAll('_', ' ')}
                          </Badge>
                        </div>
                        <Form.Control
                          as="textarea"
                          aria-label={`${night.league.name} ${night.event_date} ${kind} draft`}
                          rows={5}
                          value={displayedDraftBody(night, kind)}
                          placeholder={night[kind].status === 'pending' ? 'Chorley has not drafted this yet.' : ''}
                          disabled={night[kind].status === 'sending' || night[kind].status === 'sent'}
                          onChange={(event) => updateDraftBody(night.id, kind, event.target.value)}
                          className={styles.storyTextarea}
                        />
                        <div className={styles.storyActions}>
                          <Button
                            size="sm"
                            variant="outline-primary"
                            disabled={!displayedDraftBody(night, kind) || night[kind].status === 'sending' || night[kind].status === 'sent'}
                            onClick={() => saveEditorialDraft(night, kind).catch((error) => setEditorialError(error.message))}
                          >
                            Save edits
                          </Button>
                          <Button
                            size="sm"
                            variant="success"
                            disabled={!displayedDraftBody(night, kind) || night[kind].status === 'sending' || night[kind].status === 'sent' || night[kind].status === 'skipped'}
                            onClick={() => decideEditorialDraft(night, kind, 'approve').catch((error) => setEditorialError(error.message))}
                          >
                            Approve and send
                          </Button>
                          <Form.Control
                            as="textarea"
                            rows={2}
                            value={editorialFeedback[`${night.id}-${kind}`] || ''}
                            placeholder="Feedback for Chorley: what should change?"
                            onChange={(event) => setEditorialFeedback((current) => ({ ...current, [`${night.id}-${kind}`]: event.target.value }))}
                          />
                          <Button
                            size="sm"
                            variant="outline-secondary"
                            disabled={night[kind].status === 'sending' || !editorialFeedback[`${night.id}-${kind}`]?.trim()}
                            onClick={() => generateEditorialDraft(
                              night,
                              kind,
                              editorialFeedback[`${night.id}-${kind}`],
                              ['sent', 'skipped'].includes(night[kind].status)
                            ).catch((error) => setEditorialError(error.message))}
                          >
                            Refine with feedback
                          </Button>
                          <Button
                            size="sm"
                            variant="outline-dark"
                            disabled={night[kind].status === 'sending'}
                            onClick={() => generateEditorialDraft(
                              night,
                              kind,
                              '',
                              ['sent', 'skipped'].includes(night[kind].status)
                            ).catch((error) => setEditorialError(error.message))}
                          >
                            Start over
                          </Button>
                          <Button
                            size="sm"
                            variant="outline-danger"
                            disabled={night[kind].status === 'sending' || night[kind].status === 'sent' || night[kind].status === 'skipped'}
                            onClick={() => decideEditorialDraft(night, kind, 'skip').catch((error) => setEditorialError(error.message))}
                          >
                            Skip
                          </Button>
                        </div>
                      </div>
                    ))}
                  </Card.Body>
                </Card>
              ))}
            </Card.Body>
          </Card>
        </div>
      )}

      {activeTab === 'drivers' && (
        <div className={styles.editorialPanel}>
          <Card className={styles.broadcastCard}>
            <Card.Header className={styles.broadcastCardHeader}>
              <span>Canonical driver identities</span>
              <Button variant="outline-primary" size="sm" onClick={fetchDrivers} disabled={driversLoading}>
                {driversLoading ? <Spinner size="sm" /> : 'Refresh'}
              </Button>
            </Card.Header>
            <Card.Body>
              {editorialError && <Alert variant="danger">{editorialError}</Alert>}
              <Form onSubmit={(event) => createDriverIdentity(event).catch((error) => setEditorialError(error.message))} className={styles.newDriverForm}>
                <Form.Control
                  value={newDriverName}
                  onChange={(event) => setNewDriverName(event.target.value)}
                  placeholder="Canonical driver name"
                />
                <Button type="submit" disabled={!newDriverName.trim()}>Add driver</Button>
              </Form>
              {driversLoading ? (
                <div className={styles.loadingContainer}><Spinner /><span>Loading identities...</span></div>
              ) : driverIdentities.map((driver) => {
                const aliasDraft = aliasDrafts[driver.id] || { source: 'DISCORD', alias: '', external_id: '' };
                return (
                  <Card key={driver.id} className={styles.driverCard}>
                    <Card.Header className={styles.storyHeader}>
                      <strong>{driver.display_name || driver.canonical_name}</strong>
                      <Badge bg="secondary">{driver.aliases.length} aliases</Badge>
                    </Card.Header>
                    <Card.Body>
                      <div className={styles.aliasList}>
                        {driver.aliases.map((alias, index) => (
                          <Badge key={`${alias.source}-${alias.external_id}-${index}`} bg={alias.source === 'DISCORD' ? 'info' : 'dark'} text={alias.source === 'DISCORD' ? 'dark' : undefined}>
                            {alias.source}: {alias.alias || alias.external_id}
                          </Badge>
                        ))}
                      </div>
                      <div className={styles.aliasForm}>
                        <Form.Select
                          aria-label={`Alias source for ${driver.display_name || driver.canonical_name}`}
                          value={aliasDraft.source}
                          onChange={(event) => setAliasDrafts((current) => ({ ...current, [driver.id]: { ...aliasDraft, source: event.target.value } }))}
                        >
                          <option value="DISCORD">Discord</option>
                          <option value="AMS2">AMS2</option>
                          <option value="AC">Assetto Corsa</option>
                          <option value="STEAM">Steam</option>
                          <option value="LEGACY">Legacy</option>
                        </Form.Select>
                        <Form.Control
                          value={aliasDraft.alias}
                          onChange={(event) => setAliasDrafts((current) => ({ ...current, [driver.id]: { ...aliasDraft, alias: event.target.value } }))}
                          placeholder="Display/name alias"
                        />
                        <Form.Control
                          value={aliasDraft.external_id}
                          onChange={(event) => setAliasDrafts((current) => ({ ...current, [driver.id]: { ...aliasDraft, external_id: event.target.value } }))}
                          placeholder={aliasDraft.source === 'DISCORD' ? 'Discord user ID' : 'Stable external ID (optional)'}
                        />
                        <Button onClick={() => addDriverAlias(driver.id).catch((error) => setEditorialError(error.message))}>Add alias</Button>
                      </div>
                    </Card.Body>
                  </Card>
                );
              })}
            </Card.Body>
          </Card>
        </div>
      )}

      {/* Broadcast Tab */}
      {activeTab === 'broadcast' && (
        <div className={styles.broadcastPanel}>
          <Card className={`${styles.broadcastCard} ${styles.previewBroadcastCard}`}>
            <Card.Header className={styles.broadcastCardHeader}>
              <span>Race Preview Broadcast</span>
              <Button variant="outline-primary" size="sm" onClick={fetchRaceNights} disabled={raceNightsLoading}>
                {raceNightsLoading ? <Spinner size="sm" /> : 'Refresh'}
              </Button>
            </Card.Header>
            <Card.Body>
              {editorialError && <Alert variant="danger">{editorialError}</Alert>}
              <p className={styles.broadcastDescription}>
                Generate one preview for the full race night, review it, then approve it for Discord.
              </p>
              <Form.Group controlId="race-night-select" className="mb-3">
                <Form.Label>Race night</Form.Label>
                <Form.Select
                  value={selectedPreviewNightId}
                  onChange={(event) => {
                    setSelectedPreviewNightId(event.target.value);
                    setPreviewResult(null);
                    setForcePreviewRegeneration(false);
                    setPreviewFeedback('');
                  }}
                  disabled={raceNightsLoading || previewGenerating}
                >
                  <option value="">Choose an upcoming race night...</option>
                  {raceNights.map((night) => (
                    <option key={night.id} value={night.id}>
                      {night.event_date} - {night.league.name} ({night.rounds.length} round{night.rounds.length === 1 ? '' : 's'}) - {night.preview.status}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>

              {selectedPreviewNight && (
                <>
                  <div className={styles.previewRounds}>
                    {selectedPreviewNight.rounds.map((round, index) => (
                      <span key={round.id} className={styles.roundItem}>
                        R{index + 1}: {round.track_name || `Track ${round.track_id}`}
                      </span>
                    ))}
                  </div>
                  <div className={styles.storyDraftHeader}>
                    <strong>Preview draft</strong>
                    <Badge bg={selectedPreviewNight.preview.status === 'sent' ? 'success' : selectedPreviewNight.preview.status === 'awaiting_approval' ? 'warning' : 'secondary'}>
                      {selectedPreviewNight.preview.status.replaceAll('_', ' ')}
                    </Badge>
                  </div>
                  <Form.Control
                    as="textarea"
                    aria-label={`Race-night preview draft for ${selectedPreviewNight.league.name} ${selectedPreviewNight.event_date}`}
                    rows={7}
                    value={displayedDraftBody(selectedPreviewNight, 'preview')}
                    disabled={previewGenerating || selectedPreviewNight.preview.status === 'sending' || selectedPreviewNight.preview.status === 'sent'}
                    placeholder="No draft yet. Use Generate preview now and Chorley will post it to the approval channel."
                    onChange={(event) => updateDraftBody(selectedPreviewNight.id, 'preview', event.target.value)}
                    className={styles.storyTextarea}
                  />
                  <Form.Control
                    as="textarea"
                    rows={3}
                    value={previewFeedback}
                    onChange={(event) => setPreviewFeedback(event.target.value)}
                    placeholder="Optional feedback: e.g. Make the opening more direct, focus on the title fight, or be less harsh on the midfield."
                    className={styles.feedbackTextarea}
                  />
                  {['sent', 'skipped'].includes(selectedPreviewNight.preview.status) && (
                    <Form.Check
                      type="checkbox"
                      checked={forcePreviewRegeneration}
                      onChange={(event) => setForcePreviewRegeneration(event.target.checked)}
                      label={selectedPreviewNight.preview.status === 'sent'
                        ? 'Create a replacement even though this preview was already sent'
                        : 'Reopen this skipped preview and create a replacement'}
                      className="mt-2"
                    />
                  )}
                  <div className={styles.storyActions}>
                    <Button
                      variant="primary"
                      disabled={previewGenerating || (['sent', 'skipped'].includes(selectedPreviewNight.preview.status) && !forcePreviewRegeneration)}
                      onClick={generatePreviewNow}
                    >
                      {previewGenerating ? <><Spinner size="sm" className="me-2" />Generating...</> : previewFeedback.trim() ? 'Refine with feedback' : ['sent', 'skipped'].includes(selectedPreviewNight.preview.status) ? 'Generate replacement' : 'Generate preview now'}
                    </Button>
                    <Button
                      variant="outline-primary"
                      disabled={!displayedDraftBody(selectedPreviewNight, 'preview') || previewGenerating}
                      onClick={() => saveEditorialDraft(selectedPreviewNight, 'preview').catch((error) => setPreviewResult({ success: false, message: error.message }))}
                    >
                      Save edits
                    </Button>
                    <Button
                      variant="success"
                      disabled={!displayedDraftBody(selectedPreviewNight, 'preview') || previewGenerating || ['sending', 'sent', 'skipped'].includes(selectedPreviewNight.preview.status)}
                      onClick={() => decideEditorialDraft(selectedPreviewNight, 'preview', 'approve').catch((error) => setPreviewResult({ success: false, message: error.message }))}
                    >
                      Approve and send
                    </Button>
                  </div>
                </>
              )}
              {previewResult && (
                <Alert variant={previewResult.success ? 'success' : 'danger'} className={styles.resultAlert}>
                  {previewResult.message}
                </Alert>
              )}
            </Card.Body>
          </Card>

          <Card className={styles.broadcastCard}>
            <Card.Header className={styles.broadcastCardHeader}>
              <span>📡 Race Summary Broadcast</span>
              <Button variant="outline-primary" size="sm" onClick={onRefreshRaces} disabled={racesLoading}>
                {racesLoading ? <Spinner size="sm" /> : 'Refresh'}
              </Button>
            </Card.Header>
            <Card.Body>
              <p className={styles.broadcastDescription}>
                Select a recent race to broadcast its summary to the Discord channel.
              </p>
              
              {racesError && <Alert variant="danger">{racesError}</Alert>}
              
              {racesLoading ? (
                <div className={styles.loadingContainer}>
                  <Spinner />
                  <span>Loading races...</span>
                </div>
              ) : (
                <div className={styles.tableContainer}>
                  <Table hover size="sm" className={styles.raceTable}>
                    <thead>
                      <tr>
                        <th></th>
                        <th>Date</th>
                        <th>Game</th>
                        <th>Track</th>
                        <th>Class</th>
                        <th>League</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentRaces.map((race) => (
                        <tr 
                          key={raceKey(race)}
                          className={`${styles.raceRow} ${selectedRace && raceKey(selectedRace) === raceKey(race) ? styles.selected : ''}`}
                          onClick={() => handleSelectRace(race)}
                        >
                          <td>
                            <Form.Check 
                              type="radio"
                              checked={selectedRace !== null && raceKey(selectedRace) === raceKey(race)}
                              onChange={() => handleSelectRace(race)}
                              className={styles.radioCheck}
                            />
                          </td>
                          <td>{race.end_time_formatted}</td>
                          <td><GameBadge game={race.game} /></td>
                          <td>{race.track_name}</td>
                          <td>{race.vehicle_class_name}</td>
                          <td>
                            {race.league_name ? (
                              <Badge bg="primary">{race.league_name}</Badge>
                            ) : (
                              <span className={styles.noLeague}>—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
              
              {selectedRace && (
                <div className={styles.broadcastControls}>
                  <div className={styles.selectedInfo}>
                    <strong>Selected:</strong> {selectedRace.track_name} ({selectedRace.end_time_formatted})
                  </div>
                  
                  <div className={styles.optionsRow}>
                    <Form.Check
                      type="switch"
                      id="with-league-switch"
                      label="Include league standings summary"
                      checked={withLeague}
                      onChange={(e) => setWithLeague(e.target.checked)}
                      disabled={!selectedRace.league_id}
                      className={styles.leagueSwitch}
                    />
                    
                    <Button 
                      variant="success"
                      onClick={handleBroadcast}
                      disabled={broadcasting}
                      className={styles.broadcastButton}
                    >
                      {broadcasting ? (
                        <>
                          <Spinner size="sm" className="me-2" />
                          Broadcasting...
                        </>
                      ) : (
                        '📢 Broadcast to Discord'
                      )}
                    </Button>
                  </div>
                  
                  {!selectedRace.league_id && (
                    <small className="text-muted">
                      This race is not affiliated with a league. League summary option disabled.
                    </small>
                  )}
                </div>
              )}
              
              {broadcastResult && (
                <Alert 
                  variant={broadcastResult.success ? 'success' : 'danger'} 
                  className={styles.resultAlert}
                >
                  {broadcastResult.message}
                </Alert>
              )}
            </Card.Body>
          </Card>
        </div>
      )}

      {/* Chat Tab */}
      {activeTab === 'chat' && (
        <div className={styles.chatPanel}>
          <div className={styles.chatHeader}>
            <span>Chat with Chorley</span>
            <Button 
              variant="outline-secondary" 
              size="sm" 
              onClick={handleResetConversation}
            >
              Reset Conversation
            </Button>
          </div>
          
          <div className={styles.chatMessages}>
            {messages.length === 0 && (
              <div className={styles.chatEmpty}>
                <p>No messages yet. Start chatting with Chorley!</p>
                <small className="text-muted">Messages here won't be sent to Discord.</small>
              </div>
            )}
            {messages.map((msg, idx) => (
              <div 
                key={idx} 
                className={`${styles.chatMessage} ${styles[msg.role]}`}
              >
                <div className={styles.messageHeader}>
                  <strong>{msg.role === 'user' ? 'You' : msg.role === 'assistant' ? 'Chorley' : 'System'}</strong>
                  <small>{formatTime(msg.timestamp)}</small>
                </div>
                <div className={styles.messageContent}>
                  {msg.content}
                </div>
                {msg.functionsCalled?.length > 0 && (
                  <div className={styles.functionsUsed}>
                    <small>Functions: {msg.functionsCalled.join(', ')}</small>
                  </div>
                )}
              </div>
            ))}
            {isSending && (
              <div className={`${styles.chatMessage} ${styles.assistant}`}>
                <div className={styles.messageContent}>
                  <Spinner size="sm" className="me-2" />
                  Chorley is thinking...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <Form onSubmit={handleSendMessage} className={styles.chatInput}>
            <Form.Control
              type="text"
              placeholder="Type a message..."
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              disabled={isSending}
              className={styles.inputField}
            />
            <Button 
              type="submit" 
              variant="primary" 
              disabled={!inputMessage.trim() || isSending}
              className={styles.sendButton}
            >
              Send
            </Button>
          </Form>
        </div>
      )}

      {/* Logs Tab */}
      {activeTab === 'logs' && (
        <div className={styles.logsPanel}>
          <div className={styles.logsHeader}>
            <span>Recent Logs</span>
            <Button 
              variant="outline-secondary" 
              size="sm" 
              onClick={fetchLogs}
              disabled={logsLoading}
            >
              {logsLoading ? <Spinner size="sm" /> : 'Refresh'}
            </Button>
          </div>
          
          <div className={styles.logsContainer}>
            {logs.length === 0 ? (
              <div className={styles.logsEmpty}>
                <p>No logs available.</p>
              </div>
            ) : (
              logs.map((log, idx) => (
                <div 
                  key={idx} 
                  className={`${styles.logEntry} ${styles[log.level]}`}
                >
                  <span className={styles.logTime}>{formatTime(log.timestamp)}</span>
                  <span className={styles.logLevel}>{log.level.toUpperCase()}</span>
                  <span className={styles.logMessage}>{log.message}</span>
                </div>
              ))
            )}
            <div ref={logsEndRef} />
          </div>
        </div>
      )}
    </div>
  );
};

export default ChorleyConsole;
