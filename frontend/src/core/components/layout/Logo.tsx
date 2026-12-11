import Image from "next/image";

import logo from "../../../../public/brand/fip-logo.png";
import logoDark from "../../../../public/brand/fip-logo-dark.png";

interface LogoProps {
  /** Rendered height in px; width follows the artwork's aspect ratio. */
  height?: number;
  className?: string;
  priority?: boolean;
}

/**
 * The FiP brand lockup (monogram, wordmark and tagline). White lettering (public/brand/fip-logo.png) on dark surfaces; on light ones
 * (the mocks' light theme, the notes' paper) the same artwork with navy lettering (fip-logo-dark.png: the white pixels made #0b1120,
 * the gold mark untouched). Never re-typeset.
 */
export function Logo({
  height = 32,
  className = "",
  priority = false,
}: LogoProps) {
  const width = Math.round((height * logo.width) / logo.height);
  return (
    <>
      <Image
        src={logo}
        alt="Finance in Practice"
        width={width}
        height={height}
        priority={priority}
        className={`light:hidden ${className}`}
      />
      <Image
        src={logoDark}
        alt="Finance in Practice"
        width={width}
        height={height}
        priority={priority}
        className={`hidden light:block ${className}`}
      />
    </>
  );
}
