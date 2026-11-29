import { HealthResponse } from '@edgepong/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { httpGet } from '../../../shared/api';

export function useServerHealth(): UseQueryResult<HealthResponse, Error> {
  return useQuery({
    queryKey: ['server-health'],
    queryFn: () => httpGet('/healthz', HealthResponse),
  });
}
