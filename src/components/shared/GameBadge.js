import { Badge } from "react-bootstrap";

// Small per-entry indicator of which game a race history/league entry's data
// came from. AMS2 is the default/legacy game; AC entries are the new addition.
const GameBadge = ({ game, className = "" }) => {
  const isAc = game === "AC";
  return (
    <Badge
      bg={isAc ? "danger" : "secondary"}
      className={`game-badge ${className}`}
      style={{ fontSize: "0.6em", verticalAlign: "middle" }}
    >
      {isAc ? "Assetto Corsa" : "Automobilista 2"}
    </Badge>
  );
};

export default GameBadge;
