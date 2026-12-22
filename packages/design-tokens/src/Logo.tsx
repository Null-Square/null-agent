import mark from '../assets/mark.svg';

/** The mark: one yellow square, the same in both themes. */
export interface LogoProps {
  className?: string;
  alt?: string;
}

export const Logo = ({ className = 'w-6 h-6', alt = 'Null AI' }: LogoProps) => (
  <img src={mark} alt={alt} className={className} decoding="async" />
);
