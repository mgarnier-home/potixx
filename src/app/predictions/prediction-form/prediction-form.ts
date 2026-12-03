import { HttpErrorResponse } from "@angular/common/http";
import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { map } from "rxjs";
import { birthDateOf, validatePrediction } from "../core/prediction";
import type { PredictionErrors, PredictionFormValue, PredictionInput } from "../core/prediction";
import { BIRTH_MONTHS, EYE_COLORS, PREDICTION_LIMITS, SEXES, YES_NO } from "../prediction-content";
import { PredictionsApi } from "../predictions-api";

/** Onglet « Pronostics » : formulaire d'envoi d'un pronostic sur le bébé. */
@Component({
  selector: "app-prediction-form",
  imports: [ReactiveFormsModule],
  templateUrl: "./prediction-form.html",
  styleUrl: "./prediction-form.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PredictionForm {
  private readonly api = inject(PredictionsApi);

  protected readonly limits = PREDICTION_LIMITS;
  protected readonly sexes = SEXES;
  protected readonly eyeColors = EYE_COLORS;
  protected readonly yesNo = YES_NO;

  protected readonly form = new FormGroup({
    name: new FormControl("", { nonNullable: true }),
    sex: new FormControl("", { nonNullable: true }),
    birthDay: new FormControl("", { nonNullable: true }),
    birthMonth: new FormControl("", { nonNullable: true }),
    heightCm: new FormControl<number | null>(null),
    weightKg: new FormControl<number | null>(null),
    eyeColor: new FormControl("", { nonNullable: true }),
    moreHairThanDad: new FormControl("", { nonNullable: true }),
    firstName: new FormControl("", { nonNullable: true }),
  });

  protected readonly birthDays = Array.from({ length: 31 }, (_, i) =>
    String(i + 1).padStart(2, "0"),
  );
  protected readonly birthMonths = BIRTH_MONTHS;

  private readonly value = toSignal(this.form.valueChanges.pipe(map(() => this.formValue())), {
    initialValue: this.formValue(),
  });

  /** Les erreurs ne s'affichent qu'après la première tentative d'envoi, puis suivent la saisie. */
  private readonly attempted = signal(false);
  protected readonly errors = computed<PredictionErrors>(() =>
    this.attempted() ? validatePrediction(this.value()) : {},
  );

  protected readonly status = signal<"editing" | "sending" | "sent">(
    this.api.hasSent() ? "sent" : "editing",
  );
  protected readonly serverError = signal<string | null>(null);

  private formValue(): PredictionFormValue {
    const { birthDay, birthMonth, ...rest } = this.form.getRawValue();
    return { ...rest, birthDate: birthDateOf(birthDay, birthMonth) };
  }

  /** Plusieurs personnes peuvent partager un téléphone : on repart d'un formulaire vierge. */
  protected addAnother(): void {
    this.form.reset();
    this.attempted.set(false);
    this.serverError.set(null);
    this.status.set("editing");
  }

  protected submit(): void {
    this.attempted.set(true);
    const value = this.formValue();
    if (Object.keys(validatePrediction(value)).length > 0 || this.status() !== "editing") {
      return;
    }
    this.status.set("sending");
    this.serverError.set(null);
    // La validation garantit les types : sexe et couleur connus, nombres renseignés.
    this.api.create(value as PredictionInput).subscribe({
      next: () => this.status.set("sent"),
      error: (err: unknown) => {
        this.status.set("editing");
        this.serverError.set(messageOf(err));
      },
    });
  }
}

function messageOf(err: unknown): string {
  const body: unknown = err instanceof HttpErrorResponse ? err.error : null;
  if (err instanceof HttpErrorResponse && err.status === 400 && isErrorBody(body)) {
    return body.error;
  }
  return "L'envoi a échoué, réessayez dans un instant.";
}

function isErrorBody(body: unknown): body is { error: string } {
  return (
    typeof body === "object" &&
    body !== null &&
    typeof (body as { error?: unknown }).error === "string"
  );
}
