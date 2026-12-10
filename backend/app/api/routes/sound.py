from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, log_audit, require_admin
from app.db.models import SoundPolicy, User, UserSoundPreference
from app.db.session import get_db
from app.schemas.ai import SoundPolicyUpdate, UserSoundPreferenceUpdate

router = APIRouter(prefix="/api/sound", tags=["sound-preferences"])


def _get_or_create_policy(db: Session) -> SoundPolicy:
    policy = db.query(SoundPolicy).first()
    if not policy:
        policy = SoundPolicy()
        db.add(policy)
        db.commit()
        db.refresh(policy)
    return policy


def _get_or_create_user_pref(db: Session, user: User, policy: SoundPolicy) -> UserSoundPreference:
    pref = db.query(UserSoundPreference).filter(UserSoundPreference.user_id == user.id).first()
    if not pref:
        pref = UserSoundPreference(
            user_id=user.id,
            master_enabled=True,
            critical_enabled=True,
            high_enabled=True,
            volume=policy.default_volume,
            audio_onboarded=False,
        )
        db.add(pref)
        db.commit()
        db.refresh(pref)
    return pref


def _serialize_sound_state(policy: SoundPolicy, pref: UserSoundPreference) -> dict:
    # Effective runtime rules enforce Admin workspace policy
    effective_critical = True if policy.critical_mandatory_sound else (pref.master_enabled and pref.critical_enabled)
    effective_high = (
        (pref.master_enabled and pref.high_enabled)
        if policy.allow_analyst_mute_high
        else pref.master_enabled
    )

    return {
        "policy": {
            "critical_mandatory_sound": policy.critical_mandatory_sound,
            "allow_analyst_mute_high": policy.allow_analyst_mute_high,
            "critical_repeat_seconds": policy.critical_repeat_seconds,
            "default_volume": policy.default_volume,
        },
        "preferences": {
            "master_enabled": pref.master_enabled,
            "critical_enabled": pref.critical_enabled,
            "high_enabled": pref.high_enabled,
            "volume": pref.volume,
            "audio_onboarded": pref.audio_onboarded,
        },
        "effective": {
            "critical_sound_active": effective_critical,
            "high_sound_active": effective_high,
            "medium_sound_active": False,
            "low_sound_active": False,
            "volume": pref.volume,
        },
    }


@router.get("/preferences")
def get_sound_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    policy = _get_or_create_policy(db)
    pref = _get_or_create_user_pref(db, current_user, policy)
    return _serialize_sound_state(policy, pref)


@router.patch("/preferences")
def update_user_sound_preferences(
    payload: UserSoundPreferenceUpdate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    policy = _get_or_create_policy(db)
    pref = _get_or_create_user_pref(db, current_user, policy)

    if payload.master_enabled is not None:
        pref.master_enabled = payload.master_enabled
    if payload.critical_enabled is not None:
        # Respect mandatory critical-alert workspace policy
        pref.critical_enabled = True if policy.critical_mandatory_sound else payload.critical_enabled
    if payload.high_enabled is not None:
        pref.high_enabled = payload.high_enabled if policy.allow_analyst_mute_high else True
    if payload.volume is not None:
        pref.volume = payload.volume
    if payload.audio_onboarded is not None:
        pref.audio_onboarded = payload.audio_onboarded

    log_audit(
        db,
        actor_id=current_user.id,
        action="SOUND_PREFERENCES_UPDATED",
        entity_type="USER_SOUND_PREFERENCE",
        entity_id=str(current_user.id),
        details={
            "master_enabled": pref.master_enabled,
            "critical_enabled": pref.critical_enabled,
            "high_enabled": pref.high_enabled,
            "volume": pref.volume,
        },
        request=request,
    )
    db.commit()
    return _serialize_sound_state(policy, pref)


@router.patch("/policy")
def update_workspace_sound_policy(
    payload: SoundPolicyUpdate,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    policy = _get_or_create_policy(db)
    if payload.critical_mandatory_sound is not None:
        policy.critical_mandatory_sound = payload.critical_mandatory_sound
    if payload.allow_analyst_mute_high is not None:
        policy.allow_analyst_mute_high = payload.allow_analyst_mute_high
    if payload.critical_repeat_seconds is not None:
        policy.critical_repeat_seconds = payload.critical_repeat_seconds
    if payload.default_volume is not None:
        policy.default_volume = payload.default_volume
    policy.updated_by_id = admin_user.id

    log_audit(
        db,
        actor_id=admin_user.id,
        action="WORKSPACE_SOUND_POLICY_UPDATED",
        entity_type="SOUND_POLICY",
        entity_id=str(policy.id),
        details={
            "critical_mandatory_sound": policy.critical_mandatory_sound,
            "allow_analyst_mute_high": policy.allow_analyst_mute_high,
            "critical_repeat_seconds": policy.critical_repeat_seconds,
        },
        request=request,
    )
    db.commit()
    pref = _get_or_create_user_pref(db, admin_user, policy)
    return _serialize_sound_state(policy, pref)
