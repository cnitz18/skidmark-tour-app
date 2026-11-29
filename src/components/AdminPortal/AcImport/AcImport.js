import { useCallback, useEffect, useRef, useState } from "react";
import { Accordion, Alert, Badge, Button, Card, Col, Form, Row, Spinner, Table } from "react-bootstrap";
import msToTime from "../../../utils/msToTime";
import NameMapper from "../../../utils/Classes/NameMapper";
import getAPIData from "../../../utils/getAPIData";
import styles from "./AcImport.module.css";

const API_BASE = process.env.REACT_APP_AMS2API;
const RACE_TYPES = ["", "sprint", "standard", "feature", "endurance"];
const STAGE_LABELS = { PRACTICE: "Practice", QUALIFY: "Qualifying", RACE: "Race" };

const getAdminHeaders = () => ({ "X-Admin-Key": sessionStorage.getItem("adminKey") || "" });

// Truncate an ISO datetime string to the "YYYY-MM-DDTHH:mm" shape <input type="datetime-local"> expects.
const toDatetimeLocal = (iso) => (iso ? iso.slice(0, 16) : "");

// Fields the backend's commit endpoint actually wants — strips the UI-only
// `_leagueId`/`_raceDateId`/`_saveStatus`/etc. bookkeeping before sending.
const toCommitPayload = (group) => ({
  track_name: group.track_name,
  track_config: group.track_config,
  car_model: group.car_model,
  session_date: group.session_date,
  race_type: group.race_type,
  source_filenames: group.source_filenames,
  warnings: group.warnings,
  finished: group.finished,
  isHistoricalOrIncomplete: group.isHistoricalOrIncomplete,
  stages: group.stages,
});

const SaveStatusBadge = ({ status, error }) => {
  switch (status) {
    case "saving": return <Badge bg="secondary"><Spinner animation="border" size="sm" className="me-1" />Saving race…</Badge>;
    case "saved": return <Badge bg="success">Race saved ✓</Badge>;
    case "error": return <Badge bg="danger" title={error}>Race save failed ✗</Badge>;
    default: return <Badge bg="light" text="dark">Not saved yet</Badge>;
  }
};

const LeagueStatusBadge = ({ status, error }) => {
  switch (status) {
    case "skipped": return <Badge bg="light" text="dark">No league selected</Badge>;
    case "recalculating": return <Badge bg="secondary"><Spinner animation="border" size="sm" className="me-1" />Recalculating league…</Badge>;
    case "updated": return <Badge bg="success">League updated ✓</Badge>;
    case "error": return <Badge bg="danger" title={error}>League update failed ✗</Badge>;
    default: return null;
  }
};

const AcImport = () => {
  const [files, setFiles] = useState([]);
  const [isDragActive, setIsDragActive] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [error, setError] = useState(null);
  const [fileErrors, setFileErrors] = useState([]);
  const [groups, setGroups] = useState(null);
  const [acLeagues, setAcLeagues] = useState([]);
  const [raceSlotsByLeague, setRaceSlotsByLeague] = useState({});
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetch(`${API_BASE}/api/admin/active-leagues/`, { headers: getAdminHeaders() })
      .then((res) => res.json())
      .then((res) => setAcLeagues((res?.leagues || []).filter((l) => l.game === "AC")))
      .catch(() => setAcLeagues([]));
  }, []);

  const handleFiles = useCallback((newFiles) => {
    const jsonFiles = Array.from(newFiles).filter((f) => f.name.toLowerCase().endsWith(".json"));
    setFiles((prev) => [...prev, ...jsonFiles]);
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setIsDragActive(false);
    handleFiles(e.dataTransfer.files);
  }, [handleFiles]);

  const handleDragOver = useCallback((e) => { e.preventDefault(); setIsDragActive(true); }, []);
  const handleDragLeave = useCallback((e) => { e.preventDefault(); setIsDragActive(false); }, []);
  const handleClick = useCallback(() => fileInputRef.current?.click(), []);
  const handleFileInput = useCallback((e) => {
    if (e.target.files) handleFiles(e.target.files);
  }, [handleFiles]);

  const removeSelectedFile = useCallback((index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleParse = useCallback(async () => {
    if (files.length === 0) {
      setError("Select at least one Assetto Corsa result file.");
      return;
    }
    setIsUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      files.forEach((f) => formData.append("files", f));
      const response = await fetch(`${API_BASE}/api/admin/ac-upload/preview/`, {
        method: "POST",
        headers: getAdminHeaders(),
        body: formData,
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Failed to parse files");
        return;
      }
      setGroups(result.groups.map((g) => ({
        ...g,
        _leagueId: "",
        _raceDateId: "",
        _saveStatus: "idle",
        _saveError: null,
        _leagueStatus: "idle",
        _leagueError: null,
      })));
      setFileErrors(result.file_errors || []);
    } catch (err) {
      setError("Network error: " + err.message);
    } finally {
      setIsUploading(false);
    }
  }, [files]);

  const updateGroup = useCallback((groupIndex, patch) => {
    setGroups((prev) => prev.map((g, i) => (i === groupIndex ? { ...g, ...patch } : g)));
  }, []);

  const handleLeagueChange = useCallback(async (groupIndex, leagueId) => {
    updateGroup(groupIndex, { _leagueId: leagueId, _raceDateId: "" });
    if (!leagueId || raceSlotsByLeague[leagueId]) return;
    try {
      const league = await getAPIData(`/leagues/get/?id=${leagueId}`);
      setRaceSlotsByLeague((prev) => ({ ...prev, [leagueId]: league?.races || [] }));
    } catch (err) {
      setRaceSlotsByLeague((prev) => ({ ...prev, [leagueId]: [] }));
    }
  }, [raceSlotsByLeague, updateGroup]);

  const updateResultField = useCallback((groupIndex, stageIndex, resultIndex, field, value) => {
    setGroups((prev) => prev.map((g, gi) => {
      if (gi !== groupIndex) return g;
      const stages = g.stages.map((s, si) => {
        if (si !== stageIndex) return s;
        const results = s.results.map((r, ri) => (ri === resultIndex ? { ...r, [field]: value } : r));
        return { ...s, results };
      });
      return { ...g, stages };
    }));
  }, []);

  const removeFileFromGroup = useCallback((groupIndex, stageIndex) => {
    setGroups((prev) => {
      const next = prev.map((g, gi) => {
        if (gi !== groupIndex) return g;
        const removedFilename = g.stages[stageIndex]?.source_filename;
        return {
          ...g,
          stages: g.stages.filter((_, si) => si !== stageIndex),
          source_filenames: g.source_filenames.filter((fn) => fn !== removedFilename),
        };
      });
      // Drop groups that end up with no stages left.
      return next.filter((g) => g.stages.length > 0);
    });
  }, []);

  const mergeWithPrevious = useCallback((groupIndex) => {
    if (groupIndex === 0) return;
    setGroups((prev) => {
      const next = [...prev];
      const current = next[groupIndex];
      const previous = next[groupIndex - 1];
      const merged = {
        ...previous,
        source_filenames: [...previous.source_filenames, ...current.source_filenames],
        warnings: [...previous.warnings, ...current.warnings],
        stages: [
          ...previous.stages,
          ...current.stages.map((s, i) => ({ ...s, order: previous.stages.length + i })),
        ],
      };
      next.splice(groupIndex - 1, 2, merged);
      return next;
    });
  }, []);

  const splitAfterStage = useCallback((groupIndex, stageIndex) => {
    setGroups((prev) => {
      const next = [...prev];
      const current = next[groupIndex];
      if (stageIndex >= current.stages.length - 1) return prev;
      const keep = current.stages.slice(0, stageIndex + 1);
      const moved = current.stages.slice(stageIndex + 1).map((s, i) => ({ ...s, order: i }));
      const movedFilenames = moved.map((s) => s.source_filename);
      const newGroup = {
        ...current,
        stages: moved,
        source_filenames: movedFilenames,
        warnings: [],
      };
      const updatedCurrent = {
        ...current,
        stages: keep,
        source_filenames: keep.map((s) => s.source_filename),
      };
      next.splice(groupIndex, 1, updatedCurrent, newGroup);
      return next;
    });
  }, []);

  // Saves + links + recalculates each group one at a time (not all-or-nothing), so a
  // failure on one race doesn't block the rest, and each row's status updates live.
  const handleSaveAll = useCallback(async () => {
    if (!groups || groups.length === 0) return;
    setIsSavingAll(true);
    setError(null);

    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      if (group._saveStatus === "saved") continue;

      updateGroup(i, { _saveStatus: "saving", _saveError: null });
      let sessionId = null;
      let leagueId = null;
      try {
        const response = await fetch(`${API_BASE}/api/admin/ac-upload/commit/`, {
          method: "POST",
          headers: { ...getAdminHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({
            group: toCommitPayload(group),
            league_race_date_id: group._raceDateId || null,
          }),
        });
        const result = await response.json();
        if (!response.ok) {
          updateGroup(i, { _saveStatus: "error", _saveError: result.error || "Failed to save" });
          continue;
        }
        sessionId = result.session_id;
        leagueId = result.league_id;
        updateGroup(i, { _saveStatus: "saved", _sessionId: sessionId });
      } catch (err) {
        updateGroup(i, { _saveStatus: "error", _saveError: "Network error: " + err.message });
        continue;
      }

      if (!leagueId) {
        updateGroup(i, { _leagueStatus: "skipped" });
        continue;
      }
      updateGroup(i, { _leagueStatus: "recalculating" });
      try {
        const response = await fetch(`${API_BASE}/api/admin/recalculate-league/`, {
          method: "POST",
          headers: { ...getAdminHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ league_id: leagueId }),
        });
        const result = await response.json();
        if (!response.ok || result.error) {
          updateGroup(i, { _leagueStatus: "error", _leagueError: result.error || "Failed to recalculate" });
        } else {
          updateGroup(i, { _leagueStatus: "updated" });
        }
      } catch (err) {
        updateGroup(i, { _leagueStatus: "error", _leagueError: "Network error: " + err.message });
      }
    }

    setIsSavingAll(false);
  }, [groups, updateGroup]);

  const startNewUpload = useCallback(() => {
    setGroups(null);
    setFiles([]);
    setFileErrors([]);
  }, []);

  const allDone = groups && groups.every((g) => g._saveStatus === "saved" || g._saveStatus === "error");

  return (
    <Card className={styles.card}>
      <Card.Header>
        <h5 className="mb-0">🏁 Import Assetto Corsa Races</h5>
      </Card.Header>
      <Card.Body>
        {error && <Alert variant="danger">{error}</Alert>}
        {fileErrors.length > 0 && (
          <Alert variant="warning">
            {fileErrors.map((msg, i) => <div key={i}>{msg}</div>)}
          </Alert>
        )}

        {!groups && (
          <>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileInput}
              accept=".json"
              multiple
              style={{ display: "none" }}
            />
            <div
              className={`${styles.uploadArea} ${isDragActive ? styles.dragActive : ""}`}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={handleClick}
            >
              <div className={styles.uploadText}>Drag & drop AC result files here, or click to browse</div>
              <div className={styles.uploadSubtext}>
                Upload a night's practice/qualify/race .json files at once — they'll be auto-grouped into sessions.
              </div>
            </div>

            {files.length > 0 && (
              <>
                <h6 className="mt-4 mb-2">Selected Files ({files.length})</h6>
                <ul className={styles.fileList}>
                  {files.map((f, i) => (
                    <li key={i}>
                      {f.name}
                      <Button variant="link" size="sm" onClick={() => removeSelectedFile(i)}>Remove</Button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="text-end mt-3">
              <Button variant="warning" onClick={handleParse} disabled={isUploading || files.length === 0}>
                {isUploading ? <><Spinner animation="border" size="sm" className="me-2" />Parsing...</> : "Parse Files"}
              </Button>
            </div>
          </>
        )}

        {groups && (
          <>
            <Accordion alwaysOpen className="mt-3">
              {groups.map((group, groupIndex) => {
                const locked = group._saveStatus !== "idle";
                const hasRace = group.stages.some((s) => s.stage_type === "RACE");
                const missingRace = !hasRace;
                const raceSlots = raceSlotsByLeague[group._leagueId] || [];

                return (
                  <Accordion.Item eventKey={String(groupIndex)} key={groupIndex}>
                    <Accordion.Header>
                      {group.track_name || "(unknown track)"} — {group.stages.map((s) => STAGE_LABELS[s.stage_type] || s.stage_type).join(" / ")}
                      {group.warnings.length > 0 && <Badge bg="warning" text="dark" className="ms-2">⚠ {group.warnings.length}</Badge>}
                      {missingRace && <Badge bg="warning" text="dark" className="ms-2">⚠ No Race session</Badge>}
                      {group._saveStatus !== "idle" && <span className="ms-2"><SaveStatusBadge status={group._saveStatus} error={group._saveError} /></span>}
                    </Accordion.Header>
                    <Accordion.Body>
                      {group.warnings.length > 0 && (
                        <Alert variant="warning" className="py-2">
                          {group.warnings.map((w, i) => <div key={i}>{w}</div>)}
                        </Alert>
                      )}
                      {missingRace && (
                        <Alert variant="warning" className="py-2">
                          This session has no Race stage — saving anyway is fine, just flagging it.
                        </Alert>
                      )}

                      {group._saveStatus !== "idle" && (
                        <div className="d-flex gap-2 mb-3">
                          <SaveStatusBadge status={group._saveStatus} error={group._saveError} />
                          <LeagueStatusBadge status={group._leagueStatus} error={group._leagueError} />
                        </div>
                      )}

                      <Row className="mb-3">
                        <Col md={3}>
                          <Form.Label>Track Name</Form.Label>
                          <Form.Control
                            disabled={locked}
                            value={group.track_name || ""}
                            onChange={(e) => updateGroup(groupIndex, { track_name: e.target.value })}
                          />
                        </Col>
                        <Col md={3}>
                          <Form.Label>Car Model</Form.Label>
                          <Form.Control
                            disabled={locked}
                            value={group.car_model || ""}
                            onChange={(e) => updateGroup(groupIndex, { car_model: e.target.value })}
                          />
                        </Col>
                        <Col md={3}>
                          <Form.Label>Session Date</Form.Label>
                          <Form.Control
                            disabled={locked}
                            type="datetime-local"
                            value={toDatetimeLocal(group.session_date)}
                            onChange={(e) => updateGroup(groupIndex, { session_date: e.target.value })}
                          />
                        </Col>
                        <Col md={3}>
                          <Form.Label>Race Type</Form.Label>
                          <Form.Select
                            disabled={locked}
                            value={group.race_type || ""}
                            onChange={(e) => updateGroup(groupIndex, { race_type: e.target.value || null })}
                          >
                            {RACE_TYPES.map((t) => <option key={t} value={t}>{t || "(none)"}</option>)}
                          </Form.Select>
                        </Col>
                      </Row>

                      <Row className="mb-3">
                        <Col md={4}>
                          <Form.Label>Link to League</Form.Label>
                          <Form.Select
                            disabled={locked}
                            value={group._leagueId}
                            onChange={(e) => handleLeagueChange(groupIndex, e.target.value)}
                          >
                            <option value="">(none — save standalone)</option>
                            {acLeagues.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                          </Form.Select>
                        </Col>
                        {group._leagueId && (
                          <Col md={5}>
                            <Form.Label>Race Slot</Form.Label>
                            <Form.Select
                              disabled={locked}
                              value={group._raceDateId}
                              onChange={(e) => updateGroup(groupIndex, { _raceDateId: e.target.value })}
                            >
                              <option value="">(select a race slot)</option>
                              {raceSlots.map((r, i) => (
                                <option key={r.id} value={r.id}>
                                  Round {i + 1} — {NameMapper.fromAcTrackName(r.track_name) || `Track #${r.track}`} — {new Date(r.date).toLocaleDateString()}
                                  {r.completed ? " (completed)" : ""}
                                </option>
                              ))}
                            </Form.Select>
                          </Col>
                        )}
                      </Row>

                      {groupIndex > 0 && (
                        <Button variant="outline-secondary" size="sm" className="mb-3" disabled={locked} onClick={() => mergeWithPrevious(groupIndex)}>
                          Merge with previous session
                        </Button>
                      )}

                      {group.stages.map((stage, stageIndex) => (
                        <Card className={styles.stageCard} key={stageIndex}>
                          <Card.Header className="d-flex justify-content-between align-items-center">
                            <span>
                              {STAGE_LABELS[stage.stage_type] || stage.stage_type}{" "}
                              <small className="text-muted">({stage.source_filename})</small>
                            </span>
                            <div>
                              {stageIndex < group.stages.length - 1 && (
                                <Button variant="outline-secondary" size="sm" className="me-2" disabled={locked} onClick={() => splitAfterStage(groupIndex, stageIndex)}>
                                  Split After
                                </Button>
                              )}
                              <Button variant="outline-danger" size="sm" disabled={locked} onClick={() => removeFileFromGroup(groupIndex, stageIndex)}>
                                Remove File
                              </Button>
                            </div>
                          </Card.Header>
                          <Card.Body>
                            <Table size="sm" responsive>
                              <thead>
                                <tr>
                                  <th>Pos</th>
                                  <th>Driver</th>
                                  <th>Car</th>
                                  <th>Best Lap</th>
                                  <th>Total Time</th>
                                </tr>
                              </thead>
                              <tbody>
                                {stage.results.map((result, resultIndex) => (
                                  <tr key={resultIndex}>
                                    <td>{result.position}</td>
                                    <td>
                                      <Form.Control
                                        size="sm"
                                        disabled={locked}
                                        value={result.driver_name}
                                        onChange={(e) => updateResultField(groupIndex, stageIndex, resultIndex, "driver_name", e.target.value)}
                                      />
                                    </td>
                                    <td>{result.car_model}</td>
                                    <td>{result.is_valid_lap ? msToTime(result.best_lap_ms) : "—"}</td>
                                    <td>{msToTime(result.total_time_ms)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </Table>
                          </Card.Body>
                        </Card>
                      ))}
                    </Accordion.Body>
                  </Accordion.Item>
                );
              })}
            </Accordion>

            <div className="d-flex justify-content-between mt-3">
              <Button variant="outline-secondary" onClick={allDone ? startNewUpload : () => { setGroups(null); setFiles([]); }} disabled={isSavingAll}>
                {allDone ? "Start New Upload" : "Cancel"}
              </Button>
              {!allDone && (
                <Button variant="warning" onClick={handleSaveAll} disabled={isSavingAll}>
                  {isSavingAll ? <><Spinner animation="border" size="sm" className="me-2" />Saving...</> : "Confirm & Save All"}
                </Button>
              )}
            </div>
          </>
        )}
      </Card.Body>
    </Card>
  );
};

export default AcImport;
