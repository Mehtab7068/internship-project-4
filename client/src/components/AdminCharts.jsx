import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';

export default function AdminCharts({ activityChartData, categoryChartData }) {
  return (
    <div className="admin-charts">
      <div className="chart-card">
        <h3>Weekly registrations & listings</h3>
        {activityChartData.length ? (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={activityChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E8E6DF" />
              <XAxis dataKey="week" fontSize={12} />
              <YAxis allowDecimals={false} fontSize={12} />
              <Tooltip />
              <Legend />
              <Bar dataKey="users" name="Users" fill="#173D32" />
              <Bar dataKey="listings" name="Listings" fill="#C6A77B" />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="card-meta">No recent weekly activity yet.</p>
        )}
      </div>
      <div className="chart-card">
        <h3>Listings by category</h3>
        {categoryChartData.length ? (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={categoryChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E8E6DF" />
              <XAxis dataKey="category" fontSize={12} />
              <YAxis allowDecimals={false} fontSize={12} />
              <Tooltip />
              <Bar dataKey="count" name="Properties" fill="#397B5A" />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="card-meta">No property category data yet.</p>
        )}
      </div>
    </div>
  );
}
