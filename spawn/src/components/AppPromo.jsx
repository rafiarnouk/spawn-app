import PropTypes from 'prop-types';
import StoreBadges from '@/components/StoreBadges';
import appLogo from '@/assets/app_promo/app_logo.png';
import firstAppImg from '@/assets/app_promo/first.png';
import secondAppImg from '@/assets/app_promo/second.png';
import thirdAppImg from '@/assets/app_promo/third.png';

/** "Get the full experience" card, the download badges for this platform and three app screenshots. */
function AppPromo({ headline = 'Get the full experience', body = 'More features, better coordination, and the full crew in one place.' }) {
  return (
    <>
      <div className="w-full bg-gray-100 rounded-xl p-4 flex items-center mb-4 text-left">
        <img src={appLogo} alt="Spawn App" className="w-12 h-12 mr-3" />
        <div className="flex-1">
          <h3 className="font-medium text-sm">{headline}</h3>
          <p className="text-xs text-gray-600">{body}</p>
        </div>
      </div>

      <StoreBadges />

      <div className="w-full flex justify-center mt-6 mb-4 space-x-2 relative">
        {[firstAppImg, secondAppImg, thirdAppImg].map((src) => (
          <div key={src} className="relative w-24 h-48 overflow-hidden rounded-xl shadow-md">
            <img src={src} alt="Spawn App Screenshot" className="w-full h-full object-cover" />
          </div>
        ))}
      </div>
    </>
  );
}

AppPromo.propTypes = {
  headline: PropTypes.string,
  body: PropTypes.string,
};

export default AppPromo;
