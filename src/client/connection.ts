/** Keep optional downloads out of the way on metered and low-bandwidth links. */
export function limitedConnection() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string; downlink?: number; rtt?: number };
  };
  return connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')
    || (connection?.downlink ?? Infinity) < 1 || (connection?.rtt ?? 0) >= 600;
}
