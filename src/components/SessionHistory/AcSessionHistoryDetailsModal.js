import { Modal } from 'react-bootstrap';
import { FaFlagCheckered } from "react-icons/fa";
import NameMapper from "../../utils/Classes/NameMapper";
import styles from './SessionHistoryDetailsModal.module.css';

// AC counterpart to SessionHistoryDetailsModal — deliberately TRIMMED, not a 1:1 port.
// AC's results files carry no AMS2-style Race Parameters flags, Weather Configuration,
// Extra Lap, In-Game Date, AI Difficulty, or Damage settings, so those sections are
// simply omitted rather than rendered empty.
const AcSessionHistoryDetailsModal = ({ show, handleClose, session, raceStage }) => {
  const trackName = NameMapper.fromAcTrackName(session?.track_name);
  const carName = NameMapper.fromAcCarModel(session?.car_model);
  const isTimedRace = !raceStage?.race_laps && raceStage?.duration_secs > 0;

  return (
    <Modal show={show} onHide={handleClose} size="lg" scrollable contentClassName={styles.modalContent}>
      <Modal.Header closeButton className={styles.modalHeader}>
        <Modal.Title className={styles.modalTitle}>
          Session Details{trackName ? ` — ${trackName}` : ''}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className={styles.modalBody}>
        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <FaFlagCheckered className={styles.sectionIcon} />
            <span>Race Configuration</span>
          </div>
          <div className={styles.detailGrid}>
            <div className={styles.detailCell}>
              <span className={styles.detailLabel}>Track</span>
              <span className={styles.detailValue}>{trackName}</span>
              {session?.track_config && <span className={styles.detailValue}>{session.track_config}</span>}
            </div>
            <div className={styles.detailCell}>
              <span className={styles.detailLabel}>Car</span>
              <span className={styles.detailValue}>{carName}</span>
            </div>
            <div className={styles.detailCell}>
              <span className={styles.detailLabel}>Race Length</span>
              <span className={styles.detailValue}>
                {isTimedRace
                  ? `${Math.round((raceStage?.duration_secs || 0) / 60)} minutes`
                  : `${raceStage?.race_laps || 0} laps`}
              </span>
            </div>
            <div className={styles.detailCell}>
              <span className={styles.detailLabel}>Grid Size</span>
              <span className={styles.detailValue}>{raceStage?.grid_size ?? 'N/A'}</span>
            </div>
          </div>
        </div>
      </Modal.Body>
    </Modal>
  );
};

export default AcSessionHistoryDetailsModal;
