import { useEffect, useState } from "react";
import { Accordion, Badge, Button, Col, Container, OverlayTrigger, Row, Tooltip } from "react-bootstrap";
import { ImTrophy } from "react-icons/im";
import { IoInformationCircleOutline } from "react-icons/io5";
import { Link } from "react-router-dom";
import getAPIData from "../../utils/getAPIData";
import NameMapper from "../../utils/Classes/NameMapper";
import GameBadge from "../shared/GameBadge";
import AcSessionHistoryDetailsModal from "./AcSessionHistoryDetailsModal";
import AcSessionHistoryEntryScoreboard from "./AcSessionHistoryEntryScoreboard";

const STAGE_LABELS = { PRACTICE: "Practice", QUALIFY: "Qualifying", RACE: "Race" };

// AC counterpart to SessionHistoryEntry — same base-card layout/elements (podium, session
// length, date, Session Details / League Info links, per-stage accordion), driven by the
// AcSession/AcSessionStage shape instead of AMS2's History/HistoryStages.
const AcSessionHistoryEntry = ({ data, showLeagueInfo }) => {
  const [raceResults, setRaceResults] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [resultsByStageId, setResultsByStageId] = useState({});
  const [loadingStageIds, setLoadingStageIds] = useState({});

  // Last RACE stage wins for the podium/session-length display if more than one exists.
  const raceStage = [...(data.stages || [])].reverse().find((s) => s.stage_type === "RACE");

  useEffect(() => {
    if (raceStage && !raceResults) {
      getAPIData(`/api/ac-results/stage-results/?stage_id=${raceStage.id}`)
        .then((res) => setRaceResults(res))
        .catch((err) => console.error(err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raceStage]);

  // Triggered by expanding a stage's accordion header — loads lazily, once, on first expand.
  const loadStageResults = (stageId) => {
    if (resultsByStageId[stageId] || loadingStageIds[stageId]) return;
    setLoadingStageIds((prev) => ({ ...prev, [stageId]: true }));
    getAPIData(`/api/ac-results/stage-results/?stage_id=${stageId}`)
      .then((res) => setResultsByStageId((prev) => ({ ...prev, [stageId]: res })))
      .catch((err) => console.error(err))
      .finally(() => setLoadingStageIds((prev) => ({ ...prev, [stageId]: false })));
  };

  const firstPlace = raceResults?.find((r) => r.position === 1);
  const secondPlace = raceResults?.find((r) => r.position === 2);
  const thirdPlace = raceResults?.find((r) => r.position === 3);

  const trackDisplayName = NameMapper.fromAcTrackName(data.track_name);
  const carDisplayName = NameMapper.fromAcCarModel(data.car_model);
  const isFeature = data.race_type && data.race_type.toLowerCase() === "feature";
  const isTimedRace = raceStage && !raceStage.race_laps && raceStage.duration_secs > 0;
  const sessionLength = raceStage ? (isTimedRace ? Math.round(raceStage.duration_secs / 60) : raceStage.race_laps) : null;
  const startTime = new Date(data.session_date);

  return (
    <Accordion className="race-details-accordion">
      <Container className={`history-entry ${data.league ? "league-entry" : ""} ${isFeature ? "feature-entry" : ""}`}>
        <Row className="history-entry-data">
          <Col lg="4" className="history-entry-data-title">
            <h5>
              {trackDisplayName}
              {isFeature && <Badge className="ms-3 feature-badge" style={{ fontSize: "0.6em", verticalAlign: "middle" }}>Feature</Badge>}
              <GameBadge game="AC" className="ms-3" />
            </h5>
            <p>{carDisplayName}</p>
          </Col>
          <Col className="text-center">
            <Row className="lessVerticalPadding">
              <label className="podium-label podium-label-main">
                <ImTrophy color="gold" className="trophy" size={40} />
                <span className={`podium-name firstPlace ${firstPlace ? "is-loaded" : "is-placeholder"}`}>
                  {firstPlace?.driver_name || "\u00A0"}
                </span>
              </label>
            </Row>
            <Row className="justify-content-md-center lessVerticalPadding">
              <Col md="auto">
                <label className="podium-label">
                  <ImTrophy color="silver" className="trophy" size={20} />
                  <small className={`podium-name podium-name-sm ${secondPlace ? "is-loaded" : "is-placeholder"}`}>
                    {secondPlace?.driver_name || "\u00A0"}
                  </small>
                </label>
              </Col>
              <Col md="auto">
                <label className="podium-label">
                  <ImTrophy color="tan" className="trophy" size={20} />
                  <small className={`podium-name podium-name-sm ${thirdPlace ? "is-loaded" : "is-placeholder"}`}>
                    {thirdPlace?.driver_name || "\u00A0"}
                  </small>
                </label>
              </Col>
            </Row>
          </Col>
          <Col xs lg="2" className="text-center">
            {sessionLength != null && (
              <div><b>{sessionLength} {isTimedRace ? "Minutes" : "Laps"}</b></div>
            )}
            {!data.finished && (
              <Button variant="outline-warning" disabled>Not Finished</Button>
            )}
            <small>{startTime.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</small>
            <br />
            <small>{startTime.toLocaleString("en", { timeStyle: "short" })}</small>
          </Col>
          <Col lg="2">
            <div className="d-flex flex-row flex-md-column gap-2 align-items-center align-items-md-end justify-content-between justify-content-lg-end w-100">
              {data.isHistoricalOrIncomplete ? (
                <OverlayTrigger placement="top" overlay={(props) => (
                  <Tooltip {...props}>Manually entered historical data. May not be fully accurate.</Tooltip>
                )}>
                  <div className="info-marker"><IoInformationCircleOutline color="red" /></div>
                </OverlayTrigger>
              ) : (
                <Link onClick={() => setShowModal(true)}>
                  <Badge bg="secondary" className="session-details-badge">Session Details</Badge>
                </Link>
              )}
              {data.league && (
                <Link to={`/league/${data.league}`} state={{ leagueId: data.league }}>
                  {showLeagueInfo && <Badge bg="info" className="league-badge">League Info</Badge>}
                </Link>
              )}
            </div>
          </Col>
        </Row>

        <AcSessionHistoryDetailsModal
          show={showModal}
          handleClose={() => setShowModal(false)}
          session={data}
          raceStage={raceStage}
        />

        {(data.stages || []).map((stage, i) => (
          <Accordion.Item eventKey={`${data.id}_${i}`} key={stage.id}>
            <Accordion.Header onClick={() => loadStageResults(stage.id)}>
              {STAGE_LABELS[stage.stage_type] || stage.stage_type} Details:
            </Accordion.Header>
            <Accordion.Body>
              <AcSessionHistoryEntryScoreboard
                stage={stage}
                results={resultsByStageId[stage.id]}
                isLoading={!!loadingStageIds[stage.id]}
              />
            </Accordion.Body>
          </Accordion.Item>
        ))}
      </Container>
    </Accordion>
  );
};

export default AcSessionHistoryEntry;
