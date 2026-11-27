import "./classics-spinner.scss";

const SEGMENTS = [
  { id: "a", color: "#fff0f2" },
  { id: "b", color: "#f8b4bc" },
  { id: "c", color: "#ee8692" },
  { id: "d", color: "#e26372" },
  { id: "e", color: "#c94455" },
  { id: "f", color: "#a53242" },
  { id: "g", color: "#802432" },
  { id: "h", color: "#5e1924" },
];

interface Props {
  size?: number;
}

export function ClassicsSpinner({ size = 16 }: Readonly<Props>) {
  return (
    <span
      className="classics-spinner"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" width={size} height={size}>
        {SEGMENTS.map((segment, index) => (
          <rect
            key={segment.id}
            x="10.4"
            y="2"
            width="3.2"
            height="6.2"
            rx="1.6"
            fill={segment.color}
            transform={`rotate(${index * 45} 12 12)`}
          />
        ))}
      </svg>
    </span>
  );
}
