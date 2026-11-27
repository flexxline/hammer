import cloudsVideo from "../../assets/hydra-clouds-2.mp4";
import "./clouds-background.scss";

export function CloudsBackground() {
  return (
    <div className="hydra-clouds" aria-hidden="true">
      <video
        className="hydra-clouds__video"
        src={cloudsVideo}
        autoPlay
        loop
        muted
        playsInline
      />
      <div className="hydra-clouds__scrim" />
    </div>
  );
}
