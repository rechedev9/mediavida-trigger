import type { ScriptApi } from "../script-api";

/** Karma charged by the peaceful deal at the LAN s3 encounter. */
export const BARGAIN_PRICE = 30;
/** Records how s3 was resolved: 1 proof, 2 pressure, 3 payment. */
export const BARGAIN_FLAG = "s3-bargain";
const PROOF_FLAG = "lan-proof";
const PAID_FLAG = "s3-bargain-paid";

type Approach = "proof" | "pressure" | "pay" | "leave";

/**
 * Secondary encounter for LAN spawn s3. Offers three peaceful solutions (proof,
 * pressure or a single karma payment) and returns true only when an agreement is
 * reached. It only touches flags and karma; the caller grants encounter rewards.
 */
export async function bargain(api: ScriptApi): Promise<boolean> {
  if (api.flag(BARGAIN_FLAG)) return true;
  let canPay = true;
  await api.say("gran-troll", "¿Pelear o hablar? Decidid pronto.");
  for (;;) {
    const options: { kind: Approach; label: string }[] = [];
    if (api.flag(PROOF_FLAG))
      options.push({ kind: "proof", label: "Mostrar prueba (gratis, da premio)" });
    options.push({
      kind: "pressure",
      label: "Presionar (marca, da premio)",
    });
    if (canPay)
      options.push({
        kind: "pay",
        label: `Pagar ${BARGAIN_PRICE} de karma (único, premio)`,
      });
    options.push({ kind: "leave", label: "Retirarse y luchar" });

    const prompt = {
      who: "gran-troll",
      text: `Con el registro pasáis gratis. Si me metéis miedo, me acordaré. Podéis pagar ${BARGAIN_PRICE} de karma una sola vez. Cualquier acuerdo da la XP y el karma del encuentro.`,
      choices: options.map((option) => option.label),
      preselect: options.length - 1,
      cancel: "ignore" as const,
      guard: true,
    };
    const choice = await api.choose(prompt);
    const picked = options[choice] ?? options.at(-1);
    if (!picked) return false;

    switch (picked.kind) {
      case "proof":
        api.setFlag(BARGAIN_FLAG, 1);
        await api.say(
          "gran-troll",
          "Esa prueba... estáis en lo cierto. Nos apartamos. Os lleváis la XP y el karma del encuentro.",
        );
        return true;
      case "pressure":
        api.setFlag(BARGAIN_FLAG, 2);
        api.setFlag("s3-bargain-pressure", 1);
        await api.say(
          "gran-troll",
          "Nos apartamos, pero esto no se olvida. Igualmente os lleváis la XP y el karma del encuentro.",
        );
        return true;
      case "pay":
        if (!Number.isFinite(api.state.karma) || api.state.karma < BARGAIN_PRICE) {
          // Refusing or lacking balance keeps the other paths open without requiring a top-up.
          canPay = false;
          await api.say(
            null,
            `No os llega el karma: tenéis ${api.state.karma} y cuesta ${BARGAIN_PRICE}. Podéis probar otra vía o retiraros; no hace falta recargar.`,
          );
          continue;
        }
        if (!api.flag(PAID_FLAG)) {
          api.state.karma -= BARGAIN_PRICE;
          api.setFlag(PAID_FLAG, 1);
        }
        api.setFlag(BARGAIN_FLAG, 3);
        await api.say(
          "gran-troll",
          `Trato hecho: ${BARGAIN_PRICE} de karma pagados una sola vez. Nos apartamos y os lleváis la XP y el karma del encuentro.`,
        );
        return true;
      case "leave":
        await api.say("gran-troll", "Entonces sacad los dados. ¡Zasca!");
        return false;
    }
  }
}
