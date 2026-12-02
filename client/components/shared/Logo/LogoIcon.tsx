export interface LogoIconProps {
	size?: number;
	className?: string;
	loop?: boolean;
}

const MARK_PATH =
	"M29.516778523489933 56.0C41.677852348993284 56.0 49.19463087248322 48.48322147651007 49.19463087248322 36.0C49.19463087248322 23.516778523489933 41.677852348993284 16.0 29.516778523489933 16.0H14.80536912751678V56.0ZM24.281879194630875 47.89261744966443V24.107382550335572H28.97986577181208C35.986577181208055 24.107382550335572 39.718120805369125 27.328859060402685 39.718120805369125 36.0C39.718120805369125 44.671140939597315 35.986577181208055 47.89261744966443 29.114093959731544 47.89261744966443Z";

/** DASHIE Link mark: rounded tile with a "D" and accent dot, bound to theme tokens. */
export function LogoIcon({ size = 36, className }: LogoIconProps) {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width={size}
			height={size}
			viewBox="0 0 72 72"
			fill="none"
			className={className}
			data-logo-icon=""
			aria-hidden="true"
			focusable="false"
		>
			<rect
				x="2"
				y="2"
				width="68"
				height="68"
				rx="18"
				fill="var(--logo-foreground, #126e68)"
			/>
			<path fill="var(--logo-glyph, #ffffff)" d={MARK_PATH} />
			<circle cx="55" cy="51" r="6" fill="var(--logo-accent, #83dccc)" />
		</svg>
	);
}
