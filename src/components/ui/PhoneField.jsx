import { ALL_PHONE_COUNTRIES, callingCode, phoneCountryName } from '../../utils/phoneField';

// Reusable country-code picker + number box. The parent owns country and value and runs validatePhone() on save.
// Optional: id, inputRef, onBlur, hint (helper line when there is no error), disabled, and `children`,
// which replace the default error/hint line when a page needs its own (for example an action beside the error).
const PhoneField = ({ id, inputRef, country, value, onCountry, onValue, onBlur, error, hint, disabled = false, children }) => (
  <div>
    <div className="flex gap-2">
      <select aria-label="Country code" value={country} disabled={disabled} onChange={e => onCountry(e.target.value)}
        className="px-2 py-2.5 border rounded-lg text-sm bg-white w-32 shrink-0">
        {ALL_PHONE_COUNTRIES.map((c) => (
          <option key={c} value={c}>{c} +{callingCode(c)} · {phoneCountryName(c)}</option>
        ))}
      </select>
      <input id={id} ref={inputRef} type="tel" inputMode="tel" placeholder="98765 43210" value={value} disabled={disabled}
        onChange={e => onValue(e.target.value)} onBlur={onBlur} aria-invalid={!!error}
        className={`flex-1 min-w-0 px-3 py-2.5 border rounded-lg text-sm ${error ? 'border-red-400' : ''}`} />
    </div>
    {children || (error
      ? <p className="text-xs text-red-500 mt-1" role="alert">{error}</p>
      : <p className="text-xs text-gray-600 mt-1">{hint || 'Pick the country, then type the number. A number starting with + uses its own code.'}</p>)}
  </div>
);

export default PhoneField;
