import { useEffect, useMemo, useState } from "react";
import API from "../api";

const initialForm = {
  question: "",
  answer: "",
  category: "GENERAL",
};

function KnowledgeBase() {
  const [faqs, setFaqs] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [editingId, setEditingId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Fetch all FAQs
  const fetchFAQs = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await API.get("/admin/knowledge");

      setFaqs(response.data.faqs || []);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Unable to load Knowledge Base."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFAQs();
  }, []);

  // Search and category filtering
  const filteredFAQs = useMemo(() => {
    return faqs.filter((faq) => {
      const matchesSearch =
        faq.question.toLowerCase().includes(search.toLowerCase()) ||
        faq.answer.toLowerCase().includes(search.toLowerCase());

      const matchesCategory =
        categoryFilter === "ALL" ||
        faq.category === categoryFilter;

      return matchesSearch && matchesCategory;
    });
  }, [faqs, search, categoryFilter]);

  const categories = [
    ...new Set(faqs.map((faq) => faq.category)),
  ];

  // Handle form input
  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Reset form
  const resetForm = () => {
    setForm(initialForm);
    setEditingId(null);
  };

  // Add or update FAQ
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (
      !form.question.trim() ||
      !form.answer.trim() ||
      !form.category.trim()
    ) {
      setError("Please fill all fields.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      if (editingId) {
        await API.put(
          `/admin/knowledge/${editingId}`,
          form
        );

        setSuccess("FAQ updated successfully.");
      } else {
        await API.post("/admin/knowledge", form);

        setSuccess("New FAQ added successfully.");
      }

      resetForm();
      await fetchFAQs();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Unable to save FAQ."
      );
    } finally {
      setSaving(false);
    }
  };

  // Edit FAQ
  const handleEdit = (faq) => {
    setEditingId(faq._id);

    setForm({
      question: faq.question,
      answer: faq.answer,
      category: faq.category,
    });

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  // Deactivate FAQ
  const handleDeactivate = async (id) => {
    const confirmed = window.confirm(
      "Are you sure you want to deactivate this FAQ?"
    );

    if (!confirmed) return;

    try {
      setError("");
      setSuccess("");

      await API.delete(`/admin/knowledge/${id}`);

      setSuccess("FAQ deactivated successfully.");

      await fetchFAQs();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Unable to deactivate FAQ."
      );
    }
  };

  return (
    <div className="min-h-screen space-y-6 bg-slate-50 p-5 sm:p-7 lg:p-8">

      {/* Header */}
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-blue-600">
          Admin Workspace
        </p>

        <h1 className="mt-2 text-3xl font-bold text-slate-900">
          Knowledge Base
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          Manage AI support knowledge and frequently asked questions.
        </p>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">

        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">
            Total FAQs
          </p>

          <h2 className="mt-2 text-3xl font-bold text-slate-900">
            {faqs.length}
          </h2>
        </div>

        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">
            Active FAQs
          </p>

          <h2 className="mt-2 text-3xl font-bold text-green-600">
            {faqs.filter((faq) => faq.isActive).length}
          </h2>
        </div>

        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">
            Inactive FAQs
          </p>

          <h2 className="mt-2 text-3xl font-bold text-red-500">
            {faqs.filter((faq) => !faq.isActive).length}
          </h2>
        </div>

      </div>

      {/* Alerts */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700">
          {success}
        </div>
      )}

      {/* Add / Edit Form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

        <h2 className="mb-5 text-lg font-bold text-slate-800">
          {editingId ? "Edit FAQ" : "Add New FAQ"}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4">

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Question
            </label>

            <input
              type="text"
              name="question"
              value={form.question}
              onChange={handleChange}
              placeholder="Enter question"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Answer
            </label>

            <textarea
              name="answer"
              value={form.answer}
              onChange={handleChange}
              placeholder="Enter verified answer"
              rows={4}
              className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Category
            </label>

            <input
              type="text"
              name="category"
              value={form.category}
              onChange={handleChange}
              placeholder="GENERAL, TRANSACTION, REFUND..."
              className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap gap-3">

            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
            >
              {saving
                ? "Saving..."
                : editingId
                ? "Update FAQ"
                : "Add FAQ"}
            </button>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
            )}

          </div>

        </form>
      </section>

      {/* FAQ List */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

        <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">

          <h2 className="text-lg font-bold text-slate-800">
            All Knowledge Entries
          </h2>

          <button
            onClick={fetchFAQs}
            className="rounded-lg border px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            Refresh
          </button>

        </div>

        {/* Filters */}
        <div className="mb-5 grid gap-3 sm:grid-cols-2">

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search questions or answers..."
            className="rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-blue-500"
          />

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-blue-500"
          >
            <option value="ALL">All Categories</option>

            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>

        </div>

        {/* Entries */}
        {loading ? (
          <p className="py-10 text-center text-slate-500">
            Loading Knowledge Base...
          </p>
        ) : filteredFAQs.length === 0 ? (
          <p className="py-10 text-center text-slate-500">
            No FAQs found.
          </p>
        ) : (

          <div className="space-y-4">

            {filteredFAQs.map((faq) => (

              <div
                key={faq._id}
                className="rounded-xl border border-slate-200 p-5 transition hover:shadow-sm"
              >

                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">

                  <span className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-bold text-blue-600">
                    {faq.category}
                  </span>

                  <span
                    className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                      faq.isActive
                        ? "bg-green-50 text-green-700"
                        : "bg-red-50 text-red-600"
                    }`}
                  >
                    {faq.isActive ? "Active" : "Inactive"}
                  </span>

                </div>

                <h3 className="font-semibold text-slate-800">
                  {faq.question}
                </h3>

                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                  {faq.answer}
                </p>

                {faq.isActive && (
                  <div className="mt-4 flex gap-3">

                    <button
                      onClick={() => handleEdit(faq)}
                      className="rounded-lg bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-100"
                    >
                      Edit
                    </button>

                    <button
                      onClick={() => handleDeactivate(faq._id)}
                      className="rounded-lg bg-red-50 px-4 py-2 text-xs font-semibold text-red-600 hover:bg-red-100"
                    >
                      Deactivate
                    </button>

                  </div>
                )}

              </div>

            ))}

          </div>

        )}

      </section>

    </div>
  );
}

export default KnowledgeBase;