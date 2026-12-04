/**
 * DashieLink: a number that counts to its new value when it changes,
 * with a brief highlight when it goes up. Respects reduced-motion.
 */
import { useEffect, useRef, useState } from "react";

interface AnimatedNumberProps {
	value: number;
	format?: (value: number) => string;
	/** Animation length in ms. */
	duration?: number;
	className?: string;
}

const prefersReducedMotion = () =>
	typeof window !== "undefined" &&
	window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function AnimatedNumber({
	value,
	format = (n) => n.toLocaleString(),
	duration = 700,
	className = "",
}: AnimatedNumberProps) {
	const [display, setDisplay] = useState(value);
	const [bumped, setBumped] = useState(false);
	const shown = useRef(value);
	const frame = useRef<number | undefined>(undefined);
	const bumpTimer = useRef<number | undefined>(undefined);

	useEffect(() => {
		const from = shown.current;
		if (from === value) {
			return;
		}

		window.clearTimeout(bumpTimer.current);
		if (value > from) {
			setBumped(true);
			bumpTimer.current = window.setTimeout(() => setBumped(false), 1600);
		}

		if (prefersReducedMotion()) {
			shown.current = value;
			setDisplay(value);
			return;
		}

		const start = performance.now();
		const tick = (now: number) => {
			const progress = Math.min(1, (now - start) / duration);
			const eased = 1 - Math.pow(1 - progress, 3);
			const next = Math.round(from + (value - from) * eased);
			shown.current = next;
			setDisplay(next);
			if (progress < 1) {
				frame.current = requestAnimationFrame(tick);
			}
		};
		cancelAnimationFrame(frame.current ?? 0);
		frame.current = requestAnimationFrame(tick);

		return () => cancelAnimationFrame(frame.current ?? 0);
	}, [value, duration]);

	useEffect(() => () => window.clearTimeout(bumpTimer.current), []);

	return (
		<span
			className={`animated-number${bumped ? " animated-number-bumped" : ""}${
				className ? ` ${className}` : ""
			}`}
		>
			{format(display)}
		</span>
	);
}
