import { useEffect, useRef, useState } from "react";
import "./loading-spinner.scss";

type LoadingSpinnerProps = {
  startText?: string;
  endText?: string;
};

const phase: string[] = ["\\", "|", "/", "-"];

export const LoadingSpinner = ({ startText = "", endText = "" }: LoadingSpinnerProps) => {
  const counterRef = useRef(0);
  const [text, setText] = useState(phase[counterRef.current]!);

  useEffect(() => {
    const interval = setInterval(() => {
      counterRef.current++;

      if (counterRef.current >= phase.length) {
        counterRef.current = 0;
      }

      setText(phase[counterRef.current]!);
    }, 150);

    return () => {
      clearInterval(interval);
    };
  }, [endText, startText, setText]);

  return (
    <div className="loading-spinner-container">
      {startText}
      <div className="loading-spinner-anim">{text}</div>
      {endText}
    </div>
  );
};
