import { useCallback, useMemo, useState } from "react";
import { Badge, Button, Card, Form, Modal, Nav, Spinner, Tab } from "react-bootstrap";
import { Table, TableContainer } from "@mui/material";
import msToTime from "../../utils/msToTime";
import getAPIData from "../../utils/getAPIData";
// Reuses the AMS2 scoreboard's global classes (session-score, lap-time-table,
// race/personal-fastest-*-highlight, event-card, race-event-modal, etc.) so AC entries
// look identical where the data allows it — this file is already loaded for AMS2 races.
import "./SessionHistoryEntryScoreboard.css";

// AC counterpart to SessionHistoryEntryScoreboard — same 4 tabs (Lap Times / Driver
// Comparison / Race Timeline / Performance Insights) for Race stages, 2 tabs (Lap Times /
// Timeline) for Practice/Qualifying, but with the v1 feature deltas agreed on 2026-11-29:
//   - no per-lap "Pos" column or pit in/out chart markers (no data source in AC, and no
//     heuristic attempt — see repo memory for the full reasoning)
//   - "Off-Track Start/End" replaced with a simple "N cuts this lap" marker
//   - no "State Change" timeline entries (no state-event stream in AC's export)
//   - no "Stint Pace" card at all (same pit-detection gap)

function fastestLap(laps) {
  if (!laps.length) return null;
  return laps.reduce((best, l) => (l.lap_time_ms < best.lap_time_ms ? l : best), laps[0]);
}

function bestSector(laps, field) {
  const valid = laps.filter((l) => l[field] != null);
  if (!valid.length) return null;
  return Math.min(...valid.map((l) => l[field]));
}

function getLapIntelligence(laps) {
  if (!laps.length) {
    return { fastest: null, optimal: null, potentialGain: null, leak: null, repeatablePace: null, paceDrop: null };
  }
  const fastest = fastestLap(laps);
  const s1 = bestSector(laps, "sector1_ms");
  const s2 = bestSector(laps, "sector2_ms");
  const s3 = bestSector(laps, "sector3_ms");
  const hasAllSectors = s1 != null && s2 != null && s3 != null;
  const optimal = hasAllSectors ? s1 + s2 + s3 : null;
  const potentialGain = optimal != null ? Math.max(0, fastest.lap_time_ms - optimal) : null;

  // Largest time leak: which sector loses the most time on average vs this driver's best.
  let leak = null;
  if (hasAllSectors) {
    const avg = (field) => laps.reduce((sum, l) => sum + (l[field] || 0), 0) / laps.length;
    const sectors = [
      { sector: "S1", loss: avg("sector1_ms") - s1 },
      { sector: "S2", loss: avg("sector2_ms") - s2 },
      { sector: "S3", loss: avg("sector3_ms") - s3 },
    ].sort((a, b) => b.loss - a.loss);
    leak = sectors[0];
  }

  // Best repeatable pace: best rolling-window average (5 laps, or 3 if fewer available).
  let repeatablePace = null;
  const windowSize = laps.length >= 5 ? 5 : laps.length >= 3 ? 3 : 0;
  if (windowSize > 0) {
    const sorted = [...laps].sort((a, b) => a.lap_number - b.lap_number);
    let bestAvg = Infinity;
    let bestStart = 0;
    for (let i = 0; i <= sorted.length - windowSize; i++) {
      const window = sorted.slice(i, i + windowSize);
      const avg = window.reduce((sum, l) => sum + l.lap_time_ms, 0) / windowSize;
      if (avg < bestAvg) {
        bestAvg = avg;
        bestStart = window[0].lap_number;
      }
    }
    repeatablePace = { avg: bestAvg, startLap: bestStart, windowSize };
  }

  // Largest pace drop: biggest jump between two consecutive laps.
  let paceDrop = null;
  const sorted = [...laps].sort((a, b) => a.lap_number - b.lap_number);
  for (let i = 1; i < sorted.length; i++) {
    const delta = sorted[i].lap_time_ms - sorted[i - 1].lap_time_ms;
    if (!paceDrop || delta > paceDrop.delta) {
      paceDrop = { delta, fromLap: sorted[i - 1].lap_number, toLap: sorted[i].lap_number };
    }
  }

  return { fastest, optimal, potentialGain, leak, repeatablePace, paceDrop };
}

const STAGE_LABEL = { RACE: "Race", QUALIFY: "Qualifying", PRACTICE: "Practice" };

const DriverDetailsModal = ({ show, handleClose, results, stageType, driverResult, lapsByCarId, events }) => {
  const [activeTab, setActiveTab] = useState("lapTimes");
  const [compareCarId, setCompareCarId] = useState(null);

  const myLaps = useMemo(
    () => (lapsByCarId[driverResult?.car_id] || []).slice().sort((a, b) => a.lap_number - b.lap_number),
    [lapsByCarId, driverResult]
  );
  const intel = useMemo(() => getLapIntelligence(myLaps), [myLaps]);

  const otherResults = results.filter((r) => r.car_id !== driverResult?.car_id);
  const compareLaps = useMemo(
    () => (compareCarId ? (lapsByCarId[compareCarId] || []).slice().sort((a, b) => a.lap_number - b.lap_number) : []),
    [lapsByCarId, compareCarId]
  );
  const compareResult = otherResults.find((r) => r.car_id === compareCarId);

  // Performance Insights: session-wide sector bests across every driver's laps in this stage.
  const sectorAnalysis = useMemo(() => {
    const allLaps = Object.values(lapsByCarId).flat();
    const carIdToName = {};
    results.forEach((r) => { carIdToName[r.car_id] = r.driver_name; });
    return ["sector1_ms", "sector2_ms", "sector3_ms"].map((field, i) => {
      const valid = allLaps.filter((l) => l[field] != null);
      if (!valid.length) return null;
      const best = valid.reduce((b, l) => (l[field] < b[field] ? l : b), valid[0]);
      const myBest = bestSector(myLaps, field);
      return {
        label: `S${i + 1}`,
        sessionBest: best[field],
        heldBy: carIdToName[best.car_id],
        myBest,
        gap: myBest != null ? myBest - best[field] : null,
      };
    }).filter(Boolean);
  }, [lapsByCarId, results, myLaps]);

  const cleanLaps = myLaps.filter((l) => !l.cuts);
  const paceSpread = cleanLaps.length && intel.fastest
    ? (cleanLaps.reduce((sum, l) => sum + l.lap_time_ms, 0) / cleanLaps.length) - intel.fastest.lap_time_ms
    : null;

  const timelineEntries = useMemo(() => {
    const entries = myLaps.map((l) => ({
      lap: l.lap_number,
      eventName: "Lap",
      badge: <Badge bg="secondary">Lap</Badge>,
      text: `Lap ${l.lap_number} complete - Time: ${msToTime(l.lap_time_ms)}`,
    }));
    myLaps.filter((l) => l.cuts > 0).forEach((l) => {
      entries.push({
        lap: l.lap_number,
        // Reuses AMS2's "CutTrackStart" event styling hook (yellow left-border) — closest
        // visual analogue, even though AC only gives us a per-lap count, not per-incident detail.
        eventName: "CutTrackStart",
        badge: <Badge bg="warning" text="dark">Cuts</Badge>,
        text: `${l.cuts} cut${l.cuts > 1 ? "s" : ""} this lap`,
      });
    });
    events.forEach((e) => {
      const other = e.event_type === "COLLISION_WITH_ENV" ? "the wall" : (e.other_driver_name || "<unnamed driver>");
      entries.push({
        lap: null,
        // Reuses AMS2's "Impact" event styling hook (red left-border) — same contact concept.
        eventName: "Impact",
        badge: <Badge bg="danger">Contact</Badge>,
        text: `Contact with ${other}${e.impact_speed != null ? ` (impact speed ${e.impact_speed.toFixed(1)})` : ""}`,
      });
    });
    return entries.sort((a, b) => (a.lap ?? 0) - (b.lap ?? 0));
  }, [myLaps, events]);

  const stageLabel = STAGE_LABEL[stageType] || stageType;

  return (
    <Modal show={show} onHide={handleClose} size="xl" className="race-event-modal">
      <Modal.Header closeButton className="border-bottom-0 pb-0">
        <Modal.Title className="d-flex align-items-center">
          <span className="fs-4">{stageLabel} Details</span>
          <span className="badge bg-primary ms-3 fs-6">{driverResult?.driver_name}</span>
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="pt-2">
        <Tab.Container activeKey={activeTab} onSelect={setActiveTab}>
          <Nav variant="pills" className="race-detail-pills mb-3">
            <Nav.Item>
              <Nav.Link eventKey="lapTimes" className="d-flex align-items-center justify-content-center">
                <i className="bi bi-stopwatch me-2"></i>Lap Times
              </Nav.Link>
            </Nav.Item>
            {stageType === "RACE" && (
              <Nav.Item>
                <Nav.Link eventKey="comparison" className="d-flex align-items-center justify-content-center">
                  <i className="bi bi-people me-2"></i>Driver Comparison
                </Nav.Link>
              </Nav.Item>
            )}
            <Nav.Item>
              <Nav.Link eventKey="timeline" className="d-flex align-items-center justify-content-center">
                <i className="bi bi-exclamation-triangle me-2"></i>{stageLabel} Timeline
              </Nav.Link>
            </Nav.Item>
            {stageType === "RACE" && (
              <Nav.Item>
                <Nav.Link eventKey="insights" className="d-flex align-items-center justify-content-center">
                  <i className="bi bi-lightning-charge me-2"></i>Performance Insights
                </Nav.Link>
              </Nav.Item>
            )}
          </Nav>
          <Tab.Content>
            <Tab.Pane eventKey="lapTimes">
              {intel.fastest ? (
                <div className="lap-intelligence-panel mb-3">
                  <div className="lap-intelligence-summary">
                    <div className="summary-item">
                      <span className="summary-label">Fastest Lap</span>
                      <span className="summary-value">{msToTime(intel.fastest.lap_time_ms)}</span>
                    </div>
                    {intel.optimal != null && (
                      <div className="summary-item">
                        <span className="summary-label">Optimal Lap</span>
                        <span className="summary-value">{msToTime(intel.optimal)}</span>
                      </div>
                    )}
                    {intel.potentialGain != null && (
                      <div className="summary-item">
                        <span className="summary-label">Potential Gain</span>
                        <span className="summary-value summary-gain">-{msToTime(intel.potentialGain)}</span>
                      </div>
                    )}
                  </div>

                  <div className="lap-time-table mt-3">
                    <Table>
                      <thead>
                        <tr>
                          <th className="text-center">#</th>
                          <th>Time</th>
                          <th>S1</th>
                          <th>S2</th>
                          <th>S3</th>
                          <th className="text-center">Cuts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {myLaps.map((l, i) => (
                          <tr key={l.id} className={i % 2 === 0 ? "even-row" : ""}>
                            <td className="text-center">{l.lap_number}</td>
                            <td className={l.lap_time_ms === intel.fastest.lap_time_ms ? "personal-fastest-lap-highlight" : ""}>
                              <span className="lap-time-value">{msToTime(l.lap_time_ms)}</span>
                            </td>
                            <td className={l.sector1_ms != null && l.sector1_ms === bestSector(myLaps, "sector1_ms") ? "personal-fastest-sector-highlight" : ""}>
                              <span className="sector-time-value">{l.sector1_ms != null ? (l.sector1_ms / 1000).toFixed(3) : "—"}</span>
                            </td>
                            <td className={l.sector2_ms != null && l.sector2_ms === bestSector(myLaps, "sector2_ms") ? "personal-fastest-sector-highlight" : ""}>
                              <span className="sector-time-value">{l.sector2_ms != null ? (l.sector2_ms / 1000).toFixed(3) : "—"}</span>
                            </td>
                            <td className={l.sector3_ms != null && l.sector3_ms === bestSector(myLaps, "sector3_ms") ? "personal-fastest-sector-highlight" : ""}>
                              <span className="sector-time-value">{l.sector3_ms != null ? (l.sector3_ms / 1000).toFixed(3) : "—"}</span>
                            </td>
                            <td className="text-center">{l.cuts || 0}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </div>

                  <div className="lap-intelligence-insights mb-3">
                    {intel.leak && (
                      <div className="insight-chip">
                        <div className="insight-chip-title">Largest Time Leak</div>
                        <div className="insight-chip-value">{intel.leak.sector} +{(intel.leak.loss / 1000).toFixed(3)}</div>
                      </div>
                    )}
                    {intel.repeatablePace && (
                      <div className="insight-chip">
                        <div className="insight-chip-title">Best Repeatable Pace</div>
                        <div className="insight-chip-value">{intel.repeatablePace.windowSize}-lap avg {msToTime(intel.repeatablePace.avg)}</div>
                      </div>
                    )}
                    {intel.paceDrop && (
                      <div className="insight-chip">
                        <div className="insight-chip-title">Largest Pace Drop</div>
                        <div className="insight-chip-value">+{msToTime(intel.paceDrop.delta)}</div>
                        <div className="insight-chip-detail">From lap {intel.paceDrop.fromLap} to lap {intel.paceDrop.toLap}</div>
                      </div>
                    )}
                  </div>
                  {/* No lap-time-progression chart / pit markers for AC — see repo memory. */}
                </div>
              ) : <p className="text-muted">No lap data for this driver.</p>}
            </Tab.Pane>

            {stageType === "RACE" && (
              <Tab.Pane eventKey="comparison">
                <Form.Group className="mb-3">
                  <Form.Label>Compare with</Form.Label>
                  <Form.Select value={compareCarId ?? ""} onChange={(e) => setCompareCarId(e.target.value ? parseInt(e.target.value, 10) : null)}>
                    <option value="">Select a driver…</option>
                    {otherResults.map((r) => <option key={r.car_id} value={r.car_id}>{r.driver_name} (P{r.position})</option>)}
                  </Form.Select>
                </Form.Group>
                {compareResult && (
                  <div className="lap-time-table">
                    <Table>
                      <thead>
                        <tr>
                          <th className="text-center">Lap</th>
                          <th>{driverResult.driver_name}</th>
                          <th>{compareResult.driver_name}</th>
                          <th>Lap Δ</th>
                          <th>Track Gap</th>
                        </tr>
                      </thead>
                      <tbody>
                        {myLaps.map((l, i) => {
                          const other = compareLaps.find((c) => c.lap_number === l.lap_number);
                          const delta = other ? l.lap_time_ms - other.lap_time_ms : null;
                          const gap = other ? l.timestamp - other.timestamp : null;
                          return (
                            <tr key={l.id} className={i % 2 === 0 ? "even-row" : ""}>
                              <td className="text-center">{l.lap_number}</td>
                              <td><span className="lap-time-value">{msToTime(l.lap_time_ms)}</span></td>
                              <td><span className="lap-time-value">{other ? msToTime(other.lap_time_ms) : "—"}</span></td>
                              <td className={delta != null && delta < 0 ? "personal-fastest-lap-highlight" : ""}>
                                {delta != null ? `${delta >= 0 ? "+" : ""}${(delta / 1000).toFixed(3)}s` : "—"}
                              </td>
                              <td>{gap != null ? `${gap >= 0 ? "+" : ""}${(gap / 1000).toFixed(3)}s` : "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </Table>
                  </div>
                )}
              </Tab.Pane>
            )}

            <Tab.Pane eventKey="timeline">
              {timelineEntries.length ? (
                <div className="events-container">
                  {timelineEntries.map((e, i) => (
                    <Card key={i} className="event-card mb-2" data-event={e.eventName}>
                      <Card.Body>
                        <div className="d-flex align-items-center">
                          {e.lap != null && <div className="event-time me-3">Lap {e.lap}</div>}
                          <div className="event-badge me-3">{e.badge}</div>
                          <div className="event-description">{e.text}</div>
                        </div>
                      </Card.Body>
                    </Card>
                  ))}
                </div>
              ) : (
                <div className="text-center py-4 text-muted">
                  <i className="bi bi-calendar-x fs-1 d-block mb-2"></i>
                  No timeline data for this driver
                </div>
              )}
            </Tab.Pane>

            {stageType === "RACE" && (
              <Tab.Pane eventKey="insights">
                <h5 className="mb-3">Sector Performance Analysis</h5>
                <div className="lap-intelligence-summary mb-4">
                  {sectorAnalysis.map((s) => (
                    <div key={s.label} className="summary-item">
                      <span className="summary-label">{s.label}</span>
                      <span className="summary-value">{(s.myBest / 1000).toFixed(3)}</span>
                      <div className="insight-chip-detail mt-1">Gap to Session Best: +{(s.gap / 1000).toFixed(3)}</div>
                      <div className="insight-chip-detail">Held by {s.heldBy}</div>
                    </div>
                  ))}
                </div>
                {paceSpread != null && (
                  <div className="insight-chip">
                    <div className="insight-chip-title">Pace Spread (avg − best clean lap)</div>
                    <div className="insight-chip-value">+{(paceSpread / 1000).toFixed(3)}s</div>
                    <div className="insight-chip-detail">{cleanLaps.length} clean laps used</div>
                  </div>
                )}
                {/* No Stint Pace card for AC — pit-stop detection is out of scope for v1, see repo memory. */}
              </Tab.Pane>
            )}
          </Tab.Content>
        </Tab.Container>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={handleClose}>Close</Button>
      </Modal.Footer>
    </Modal>
  );
};

const AcSessionHistoryEntryScoreboard = ({ stage, results, isLoading }) => {
  const [selectedResult, setSelectedResult] = useState(null);
  const [lapsByCarId, setLapsByCarId] = useState({});
  const [eventsForSelected, setEventsForSelected] = useState([]);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [showModal, setShowModal] = useState(false);

  const openDriverDetails = useCallback(async (result) => {
    setSelectedResult(result);
    setIsLoadingDetails(true);
    setShowModal(true);
    try {
      const lapsEntries = await Promise.all(
        results.map(async (r) => [r.car_id, await getAPIData(`/api/ac-results/stage-laps/?stage_id=${stage.id}&car_id=${r.car_id}`)])
      );
      setLapsByCarId(Object.fromEntries(lapsEntries));
      const events = await getAPIData(`/api/ac-results/stage-events/?stage_id=${stage.id}&car_id=${result.car_id}`).catch(() => []);
      setEventsForSelected(events || []);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingDetails(false);
    }
  }, [results, stage]);

  if (!stage) return null;

  return (
    <>
      {isLoading && <Spinner animation="border" size="sm" />}
      {!isLoading && !results && <span className="text-muted small">No results loaded yet.</span>}
      {results && (
        <TableContainer className="lap-time-table">
          <Table className="session-score">
            <thead>
              <tr>
                <th className="text-center">Pos</th>
                <th>Driver</th>
                <th className="d-none d-md-table-cell">Car</th>
                {stage.stage_type === "RACE" ? <th>Total Time</th> : null}
                <th>Best Lap</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.car_id}>
                  <td>{r.position}</td>
                  <td>{r.driver_name}</td>
                  <td className="d-none d-md-table-cell">{r.car_model}</td>
                  {stage.stage_type === "RACE" ? <td>{msToTime(r.total_time_ms)}</td> : null}
                  <td className={r.is_fastest_lap ? "race-fastest-lap-highlight" : ""}>
                    {r.is_valid_lap ? msToTime(r.best_lap_ms) : "—"}
                  </td>
                  <td className="justify-content-md-center d-flex">
                    <Button
                      size="sm"
                      variant="outline-info"
                      className="d-none d-md-inline-flex"
                      onClick={() => openDriverDetails(r)}
                    >
                      Details
                    </Button>
                    <Button
                      size="sm"
                      variant="outline-info"
                      className="d-inline-flex d-md-none"
                      aria-label="Open details"
                      onClick={() => openDriverDetails(r)}
                    >
                      <i className="bi bi-three-dots-vertical" aria-hidden="true"></i>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableContainer>
      )}
      {showModal && (
        isLoadingDetails ? (
          <Modal show onHide={() => setShowModal(false)}><Modal.Body className="text-center py-5"><Spinner animation="border" /></Modal.Body></Modal>
        ) : (
          <DriverDetailsModal
            show={showModal}
            handleClose={() => setShowModal(false)}
            results={results}
            stageType={stage.stage_type}
            driverResult={selectedResult}
            lapsByCarId={lapsByCarId}
            events={eventsForSelected}
          />
        )
      )}
    </>
  );
};

export default AcSessionHistoryEntryScoreboard;
