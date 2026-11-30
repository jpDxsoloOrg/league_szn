import { Link } from 'react-router-dom';
import './Wordmark.css';

/** Product name, a proper noun in every language. */
const BRAND_NAME = 'Szn League Wrestling';
const LOGO_SRC = '/images/brand/logo-header.webp';

/** Header logo: the SLW artwork, linking home. The link carries the name for screen readers. */
export default function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label={BRAND_NAME}>
      <img className="wordmark__logo" src={LOGO_SRC} alt="" width={153} height={52} />
    </Link>
  );
}
