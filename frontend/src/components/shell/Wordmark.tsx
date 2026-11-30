import { Link } from 'react-router-dom';
import './Wordmark.css';

/** Product name, a proper noun in every language. */
const BRAND_NAME = 'Szn League Wrestling';
const BRAND_MARK = 'SLW';
const BRAND_LEAD = 'Szn League';
const BRAND_TAIL = 'Wrestling';

/** Booking-desk wordmark: a slanted plate with the mark, then the name on two lines. */
export default function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label={BRAND_NAME}>
      <span className="wordmark__plate" aria-hidden="true">
        <span className="wordmark__mark">{BRAND_MARK}</span>
      </span>
      <span className="wordmark__name" aria-hidden="true">
        <span className="wordmark__name-lead">{BRAND_LEAD}</span>
        <span className="wordmark__name-accent">{BRAND_TAIL}</span>
      </span>
    </Link>
  );
}
