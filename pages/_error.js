/**
 * Loaded by Next.js for thrown render/data errors. 404s from `notFound`
 * use pages/404.js instead.
 */

import NextErrorComponent from "next/error";
import ErrorView from "../components/ErrorView";

const CustomErrorComponent = ({ statusCode }) => {
  return <ErrorView statusCode={statusCode || 500} />;
};

CustomErrorComponent.getInitialProps = async (contextData) => {
  // Next inlines `typeof window` and next.config.js inlines SENTRY_SERVER_ENABLED,
  // so Cloudflare server bundles drop this import; browsers always report.
  if (typeof window !== "undefined" || process.env.SENTRY_SERVER_ENABLED !== "false") {
    const Sentry = await import("@sentry/nextjs");
    await Sentry.captureUnderscoreErrorException(contextData);
  }
  return NextErrorComponent.getInitialProps(contextData);
};

export default CustomErrorComponent;
