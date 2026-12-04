/**
 * DashieLink: small hover card (opens on hover or keyboard focus).
 *
 * Rendered in a portal with fixed positioning so the table's scroll area
 * never clips it. Sits above the trigger, or below when there's no room.
 */
import {
	useCallback,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { createPortal } from "react-dom";

interface HoverCardProps {
	/** The trigger contents. */
	children: ReactNode;
	/** Card contents. */
	content: ReactNode;
	/** Accessible label for the trigger. */
	label: string;
	/** Extra class for the trigger. */
	className?: string;
	/** Optional click handler (makes the trigger a button action). */
	onClick?: () => void;
	/** Card alignment relative to the trigger. */
	align?: "center" | "start" | "end";
}

const OPEN_DELAY = 120;
const CLOSE_DELAY = 80;
const GAP = 8;

export default function HoverCard({
	children,
	content,
	label,
	className = "",
	onClick,
	align = "center",
}: HoverCardProps) {
	const id = useId();
	const triggerRef = useRef<HTMLButtonElement>(null);
	const cardRef = useRef<HTMLDivElement>(null);
	const timer = useRef<number | undefined>(undefined);
	const [open, setOpen] = useState(false);
	const [position, setPosition] = useState<{
		top: number;
		left: number;
	} | null>(null);

	const schedule = useCallback((next: boolean) => {
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(
			() => {
				if (!next) setPosition(null);
				setOpen(next);
			},
			next ? OPEN_DELAY : CLOSE_DELAY
		);
	}, []);

	useEffect(() => () => window.clearTimeout(timer.current), []);

	useLayoutEffect(() => {
		if (!open || !triggerRef.current || !cardRef.current) {
			return;
		}
		const trigger = triggerRef.current.getBoundingClientRect();
		const card = cardRef.current.getBoundingClientRect();
		let left =
			align === "start"
				? trigger.left
				: align === "end"
					? trigger.right - card.width
					: trigger.left + trigger.width / 2 - card.width / 2;
		left = Math.max(8, Math.min(left, window.innerWidth - card.width - 8));
		let top = trigger.top - card.height - GAP;
		if (top < 8) {
			top = trigger.bottom + GAP;
		}
		setPosition({ top, left });
	}, [open, align]);

	useEffect(() => {
		if (!open) {
			return;
		}
		const close = () => {
			setPosition(null);
			setOpen(false);
		};
		window.addEventListener("scroll", close, true);
		window.addEventListener("resize", close);
		return () => {
			window.removeEventListener("scroll", close, true);
			window.removeEventListener("resize", close);
		};
	}, [open]);

	return (
		<>
			<button
				ref={triggerRef}
				type="button"
				className={`hover-card-trigger ${className}`}
				aria-label={label}
				aria-describedby={open ? id : undefined}
				onMouseEnter={() => schedule(true)}
				onMouseLeave={() => schedule(false)}
				onFocus={() => schedule(true)}
				onBlur={() => schedule(false)}
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						setPosition(null);
						setOpen(false);
					}
				}}
				onClick={onClick}
			>
				{children}
			</button>
			{open
				? createPortal(
						<div
							ref={cardRef}
							id={id}
							role="tooltip"
							className="hover-card"
							style={{
								top: position?.top ?? -9999,
								left: position?.left ?? -9999,
								visibility: position ? "visible" : "hidden",
							}}
							onMouseEnter={() => schedule(true)}
							onMouseLeave={() => schedule(false)}
						>
							{content}
						</div>,
						document.body
					)
				: null}
		</>
	);
}
