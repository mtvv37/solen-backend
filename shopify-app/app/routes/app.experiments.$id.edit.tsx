import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useActionData, useLoaderData, useNavigation, useSubmit } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { useT } from "../i18n";
import { draftFromExperiment, draftToPayload } from "../lib/experiment-draft";
import { parseExperimentInput } from "../lib/experiment-input";
import { getExperiment, LifecycleError, updateExperiment } from "../services/experiments.server";
import { estimateInputs } from "../services/insights.server";
import { ErrorBanner } from "../components/ui";
import { ExperimentForm } from "../components/ExperimentForm";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session, redirect } = await authenticate.admin(request);
  const exp = await getExperiment(session.shop, String(params.id));
  if (!exp) throw new Response("Not found", { status: 404 });
  if (!["draft", "queued"].includes(exp.status)) throw redirect(`/app/experiments/${exp.id}`);
  return { id: exp.id, draft: draftFromExperiment(exp), traffic: await estimateInputs(session.shop) };
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { session, redirect } = await authenticate.admin(request);
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(String((await request.formData()).get("payload") || "{}"));
  } catch {
    return { errors: { variants: "invalid" } };
  }
  const parsed = parseExperimentInput(payload);
  if (!parsed.ok) return { errors: parsed.errors };
  try {
    await updateExperiment(session.shop, String(params.id), parsed.value);
  } catch (err) {
    if (err instanceof LifecycleError) return { error: err.code };
    throw err;
  }
  return redirect(`/app/experiments/${params.id}`);
};

export default function EditExperiment() {
  const { id, draft, traffic } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const t = useT();
  return (
    <s-page heading={t("form.title.edit")}>
      <s-link slot="breadcrumb-actions" href={`/app/experiments/${id}`}>
        {draft.name}
      </s-link>
      <ErrorBanner code={actionData && "error" in actionData ? actionData.error : null} />
      <ExperimentForm
        initial={draft}
        traffic={traffic}
        errors={actionData && "errors" in actionData ? actionData.errors : null}
        busy={navigation.state !== "idle"}
        onSubmit={(d) => submit({ payload: JSON.stringify(draftToPayload(d)) }, { method: "POST" })}
      />
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
