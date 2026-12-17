import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
export function Dashboard() {
  const { data } = useQuery({
    queryKey: ['regions'],
    queryFn: () =>
      api<{ cell: string; homes: number; kwhSaved: number; period: string }[]>('/analytics/regions'),
  });
  return (
    <>
      <h3>Regional estimates</h3>
      <table>
        <thead>
          <tr>
            <th>Area</th>
            <th>Homes</th>
            <th>kWh saved</th>
          </tr>
        </thead>
        <tbody>
          {data?.map((r) => (
            <tr key={r.period + r.cell}>
              <td>{r.cell}</td>
              <td>{r.homes}</td>
              <td>{Math.round(r.kwhSaved)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
