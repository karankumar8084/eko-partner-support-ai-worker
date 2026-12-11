import React, { useEffect, useState } from "react";
import API from "../api";

function RefundRequests() {
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({});
  const [actionLoading, setActionLoading] = useState("");

  const fetchRefunds = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await API.get("/admin/refunds", {
        params: { page, limit: 10 },
      });

      setRefunds(response.data.refunds || []);
      setPagination(response.data.pagination || {});
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Unable to load refund requests."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRefunds();
  }, [page]);

  const handleApprove = async (refund) => {
    const confirmed = window.confirm(
      `Are you sure you want to approve refund for transaction ${refund.transactionId}?`
    );

    if (!confirmed) return;

    try {
      setActionLoading(refund.workflowId);
      setError("");
      setSuccess("");

      const response = await API.post(
        `/admin/workflows/${encodeURIComponent(refund.workflowId)}/approve`
      );

      setSuccess(
        response.data.message || "Refund workflow approved successfully."
      );

      await fetchRefunds();
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to approve refund."
      );
    } finally {
      setActionLoading("");
    }
  };

  const handleReject = async (refund) => {
    const reason = window.prompt(
      "Please enter the reason for rejecting this refund:"
    );

    if (reason === null) return;

    if (!reason.trim()) {
      setError("Rejection reason is required.");
      return;
    }

    try {
      setActionLoading(refund.workflowId);
      setError("");
      setSuccess("");

      const response = await API.post(
        `/admin/workflows/${encodeURIComponent(refund.workflowId)}/reject`,
        { reason: reason.trim() }
      );

      setSuccess(
        response.data.message || "Refund workflow rejected successfully."
      );

      await fetchRefunds();
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to reject refund."
      );
    } finally {
      setActionLoading("");
    }
  };

  const statusStyles = {
    PROCESSING: "bg-blue-100 text-blue-700",
    WAITING_APPROVAL: "bg-amber-100 text-amber-700",
    APPROVED: "bg-indigo-100 text-indigo-700",
    REJECTED: "bg-red-100 text-red-700",
    COMPLETED: "bg-green-100 text-green-700",
    FAILED: "bg-rose-100 text-rose-700",
  };

  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6 p-5 sm:p-7 lg:p-8">

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Refund Requests
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitor and review partner refund requests.
          </p>
        </div>

        <button
          onClick={fetchRefunds}
          disabled={loading || !!actionLoading}
          className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Total Requests",
            value: pagination.total || 0,
          },
          {
            label: "Processing",
            value: refunds.filter((r) => r.status === "PROCESSING").length,
          },
          {
            label: "Waiting Approval",
            value: refunds.filter(
              (r) => r.status === "WAITING_APPROVAL"
            ).length,
          },
          {
            label: "Completed",
            value: refunds.filter((r) => r.status === "COMPLETED").length,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <p className="text-sm text-slate-500">{item.label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-xl bg-green-50 p-4 text-sm text-green-700">
          {success}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-5">
          <h2 className="font-bold text-slate-800">
            All Refund Requests
          </h2>
        </div>

        {loading ? (
          <div className="p-10 text-center text-slate-500">
            Loading refund requests...
          </div>
        ) : refunds.length === 0 ? (
          <div className="p-10 text-center text-slate-500">
            No refund requests found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-4">Transaction ID</th>
                  <th className="px-5 py-4">Partner ID</th>
                  <th className="px-5 py-4">Ticket ID</th>
                  <th className="px-5 py-4">Workflow ID</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Created At</th>
                  <th className="px-5 py-4">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {refunds.map((refund) => (
                  <tr key={refund._id} className="hover:bg-slate-50">
                    <td className="px-5 py-4 font-medium text-slate-800">
                      {refund.transactionId}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {refund.partnerId}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {refund.ticketId || "N/A"}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {refund.workflowId || "N/A"}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          statusStyles[refund.status] ||
                          "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {refund.status}
                      </span>
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {new Date(refund.createdAt).toLocaleString("en-IN")}
                    </td>

                    <td className="px-5 py-4">
                      {refund.status === "WAITING_APPROVAL" ? (
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleApprove(refund)}
                            disabled={!!actionLoading}
                            className="rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                          >
                            {actionLoading === refund.workflowId
                              ? "Processing..."
                              : "Approve"}
                          </button>

                          <button
                            onClick={() => handleReject(refund)}
                            disabled={!!actionLoading}
                            className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          No action required
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          Page {pagination.page || 1} of {pagination.totalPages || 1}
        </p>

        <div className="flex gap-2">
          <button
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40"
          >
            Previous
          </button>

          <button
            disabled={page >= (pagination.totalPages || 1) || loading}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border px-4 py-2 text-sm disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

    </div>
  );
}

export default RefundRequests;